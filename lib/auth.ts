import { betterAuth } from "better-auth";
import { accountDb } from "./account-db";
import { sendAccountEmail, syncNewsletter } from "./newsletter";

export const auth = betterAuth({
  database: accountDb(),
  baseURL: process.env.BETTER_AUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
  secret: process.env.BETTER_AUTH_SECRET || process.env.VIBETEST_SIGNING_SECRET,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    autoSignIn: false,
    minPasswordLength: 8,
    sendResetPassword: async ({ user, url }) => {
      await sendAccountEmail(user.email, "Réinitialiser votre mot de passe kayaXstudio", `Bonjour ${user.name},\n\nPour choisir un nouveau mot de passe, ouvrez ce lien :\n${url}\n\nSi vous n'avez rien demandé, ignorez cet email.`);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAccountEmail(user.email, "Validez votre adresse email kayaXstudio", `Bonjour ${user.name},\n\nValidez votre adresse email pour accéder à votre compte kayaXstudio :\n${url}\n\nSi vous n'avez pas créé ce compte, ignorez cet email.`);
    },
    afterEmailVerification: async (user) => {
      const preference = accountDb().prepare("SELECT newsletterConsent FROM user WHERE id = ?").get(user.id) as { newsletterConsent: number } | undefined;
      if (preference?.newsletterConsent) {
        try { await syncNewsletter(user.email, user.name, true); }
        catch (error) { console.error("Newsletter subscription failed after verification", error); }
      }
    },
  },
  user: {
    additionalFields: {
      acquisitionSource: { type: ["instagram", "internet", "youtube", "friends", "other"], required: true },
      newsletterConsent: { type: "boolean", required: false, defaultValue: false },
    },
  },
  databaseHooks: {
    user: {
      update: {
        before: async (data, ctx) => {
          const userId = ctx?.context.session?.user.id;
          if (typeof data.newsletterConsent === "boolean" && userId) {
            const current = accountDb().prepare("SELECT name, email, emailVerified FROM user WHERE id = ?").get(userId) as { name: string; email: string; emailVerified: number } | undefined;
            if (!current?.emailVerified) throw new Error("EMAIL_NOT_VERIFIED");
            await syncNewsletter(current.email, current.name, data.newsletterConsent);
          }
          return { data };
        },
      },
    },
  },
});
