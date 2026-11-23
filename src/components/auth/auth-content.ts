export type AuthContent = Readonly<{
  signIn: Readonly<{
    heading: string;
    instruction: string;
    unavailableHeading: string;
    unavailableMessage: string;
    emailLabel: string;
    passwordLabel: string;
    submitLabel: string;
    pendingLabel: string;
    errorMessage: string;
  }>;
  universitySelection: Readonly<{
    heading: string;
    instruction: string;
    universitySlugLabel: string;
    submitLabel: string;
    pendingLabel: string;
    errorMessage: string;
  }>;
}>;

/** Fixed English copy for the current Auth entry flow. */
export const authContent = {
  signIn: {
    heading: "Sign in",
    instruction: "Use the account provided for this CampusHub environment.",
    unavailableHeading: "Sign-in is unavailable",
    unavailableMessage:
      "CampusHub authentication is not enabled in this environment.",
    emailLabel: "Email",
    passwordLabel: "Password",
    submitLabel: "Sign in",
    pendingLabel: "Signing in…",
    errorMessage: "We couldn’t sign you in. Check your details and try again.",
  },
  universitySelection: {
    heading: "Select your university",
    instruction: "Enter the university slug provided for your account.",
    universitySlugLabel: "University slug",
    submitLabel: "Continue",
    pendingLabel: "Checking access…",
    errorMessage: "We couldn’t verify that university. Check the slug and try again.",
  },
} as const satisfies AuthContent;
