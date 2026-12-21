const express = require('express');
const { User } = require('../config/database');
const { asyncHandler, logger } = require('../middleware/errorHandler');
const { ensureAuthenticated } = require('../middleware/auth');
const { stripe } = require('../config/stripe');
const { canUserCalculate, FREE_MONTHLY_CALCULATIONS } = require('../utils/subscription');

const router = express.Router();

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://betgistics.com';
const SUBSCRIPTION_TIER = 'core_access';
// Core Access is sold through this Stripe Payment Link (the same one the
// app's Upgrade buttons use). The webhook activates the plan by matching the
// checkout email, so each user's own email is prefilled.
const STRIPE_PAYMENT_LINK = process.env.STRIPE_PAYMENT_LINK || 'https://buy.stripe.com/5kQ5kE2DOdxB1VidMjawo0O';
const paymentLinkFor = (email) => {
  const url = new URL(STRIPE_PAYMENT_LINK);
  if (email) url.searchParams.set('prefilled_email', email);
  return url.toString();
};

const resolveUserIdentifier = (req) => req.user?.googleId || req.user?._id || req.user?.id;

const findUserForRequest = async (req) => {
  const email = req.user?.email;
  const identifier = resolveUserIdentifier(req);
  let user = null;

  if (email) {
    user = await User.findOne({ email });
  }

  if (!user && identifier) {
    user = await User.findOne({ identifier });
  }

  if (user && email && user.email !== email) {
    user.email = email;
    await user.save();
  }

  return user;
};

const resolveCheckoutEmail = (session) => (
  session.customer_details?.email || session.customer_email || null
);

const isActiveSubscription = (subscription) => (
  subscription.status === 'active' || subscription.status === 'trialing'
);

router.post(
  '/create-checkout-session',
  ensureAuthenticated,
  asyncHandler(async (req, res) => {
    const user = await findUserForRequest(req);

    if (!user) {
      return res.status(404).json({ error: 'User account not found' });
    }

    return res.json({ url: paymentLinkFor(user.email) });
  })
);

router.post(
  '/calculation-access',
  ensureAuthenticated,
  asyncHandler(async (req, res) => {
    const requestUser = await findUserForRequest(req);
    const userIdentifier = resolveUserIdentifier(req);

    if (!requestUser) {
      return res.status(404).json({ error: 'User account not found' });
    }

    const { allowed, reason, user, isUnlimited } = await canUserCalculate(userIdentifier);
    const isSubscribed = isUnlimited || user.isSubscribed;

    if (allowed) {
      const remainingCalculations = isSubscribed
        ? null
        : Math.max(0, FREE_MONTHLY_CALCULATIONS - user.calculationsUsedThisMonth);

      return res.json({
        allowed: true,
        calculationsUsedThisMonth: user.calculationsUsedThisMonth,
        calculationLimit: FREE_MONTHLY_CALCULATIONS,
        remainingCalculations,
        isSubscribed,
        showPopup: !isSubscribed && remainingCalculations > 0
      });
    }

    return res.json({
      allowed: false,
      reason,
      url: paymentLinkFor(user.email),
      isSubscribed
    });
  })
);

router.post(
  '/webhook',
  asyncHandler(async (req, res) => {
    const signature = req.headers['stripe-signature'];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    if (!signature || !webhookSecret) {
      return res.status(400).send('Stripe webhook signature missing');
    }

    let event;

    try {
      event = stripe.webhooks.constructEvent(req.body, signature, webhookSecret);
    } catch (error) {
      logger.warn('Stripe webhook signature verification failed', { error: error.message });
      return res.status(400).send(`Webhook Error: ${error.message}`);
    }

    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object;
        const email = resolveCheckoutEmail(session);

        if (!email) {
          logger.warn('Checkout session completed without customer email', {
            sessionId: session.id
          });
          break;
        }

        await User.findOneAndUpdate(
          { email },
          {
            isSubscribed: true,
            subscriptionTier: SUBSCRIPTION_TIER,
            stripeCustomerId: session.customer,
            stripeSubscriptionId: session.subscription
          },
          { new: true }
        );
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const subscription = event.data.object;
        const subscribed = isActiveSubscription(subscription);

        await User.findOneAndUpdate(
          { stripeCustomerId: subscription.customer },
          {
            isSubscribed: subscribed,
            subscriptionTier: subscribed ? SUBSCRIPTION_TIER : null,
            stripeSubscriptionId: subscription.id
          },
          { new: true }
        );
        break;
      }
      case 'customer.subscription.deleted': {
        const subscription = event.data.object;

        await User.findOneAndUpdate(
          { stripeCustomerId: subscription.customer },
          {
            isSubscribed: false,
            subscriptionTier: null,
            stripeSubscriptionId: null
          },
          { new: true }
        );
        break;
      }
      default:
        logger.info('Unhandled Stripe event type', { type: event.type });
    }

    return res.json({ received: true });
  })
);

module.exports = router;
