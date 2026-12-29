export type AuthContent = Readonly<{
  signOutPendingLabel: string;
  switchUniversityLabel: string;
  signIn: Readonly<{
    heading: string;
    instruction: string;
    unavailableHeading: string;
    unavailableMessage: string;
    emailLabel: string;
    passwordLabel: string;
    mfaInstruction: string;
    mfaCodeLabel: string;
    mfaErrorMessage: string;
    mfaPasteErrorMessage: string;
    mfaSubmitLabel: string;
    mfaPendingLabel: string;
    mfaRestartLabel: string;
    submitLabel: string;
    pendingLabel: string;
    errorMessage: string;
    rateLimitMessage: string;
    rateLimitWaitMessage: (seconds: number) => string;
    retryMessage: string;
  }>;
  universitySelection: Readonly<{
    heading: string;
    instruction: string;
    slugFormatInstruction: string;
    universitySlugLabel: string;
    choicesHeading: string;
    knownChoiceInstruction: string;
    manualAlternative: string;
    choiceErrorMessage: string;
    choicesFallback: string;
    submitLabel: string;
    pendingLabel: string;
    signOutLabel: string;
    errorMessage: string;
    retryMessage: string;
    retryLabel: string;
  }>;
}>;

/** Fixed English copy for the current Auth entry flow. */
export const authContent = {
  signOutPendingLabel: "Signing out…",
  switchUniversityLabel: "Switch university",
  signIn: {
    heading: "Sign in",
    instruction: "Use the account provided for this CampusHub environment.",
    unavailableHeading: "Sign-in is unavailable",
    unavailableMessage:
      "CampusHub authentication is not enabled in this environment.",
    emailLabel: "Email",
    passwordLabel: "Password",
    mfaInstruction: "Enter the six-digit code from your authenticator app. You can paste it.",
    mfaCodeLabel: "Authentication code",
    mfaErrorMessage: "We couldn’t verify the code. Try again or start a new sign-in.",
    mfaPasteErrorMessage: "Enter or paste exactly six digits from your authenticator app.",
    mfaSubmitLabel: "Verify code",
    mfaPendingLabel: "Verifying…",
    mfaRestartLabel: "Start again",
    submitLabel: "Sign in",
    pendingLabel: "Signing in…",
    errorMessage: "We couldn’t sign you in. Check your details and try again.",
    rateLimitMessage: "Too many sign-in attempts. Wait a minute and try again.",
    rateLimitWaitMessage: (seconds: number) =>
      `Too many sign-in attempts. Wait ${seconds} ${seconds === 1 ? "second" : "seconds"} and try again.`,
    retryMessage: "Sign-in is temporarily unavailable. Please try again in a moment.",
  },
  universitySelection: {
    heading: "Select your university",
    instruction: "Enter the university code provided for your existing CampusHub account.",
    slugFormatInstruction:
      "Use up to 80 characters. Use lowercase letters and digits, with single hyphens between groups.",
    universitySlugLabel: "University code",
    choicesHeading: "Your universities",
    knownChoiceInstruction: "Choose your university to continue. You do not need a code.",
    manualAlternative: "Or use your university code.",
    choiceErrorMessage: "We couldn’t verify that university. Choose another or try your university code.",
    choicesFallback: "You can still use your university code below.",
    submitLabel: "Continue",
    pendingLabel: "Checking access…",
    signOutLabel: "Sign out",
    errorMessage: "We couldn’t verify that university. Check the code and try again.",
    retryMessage: "University selection is temporarily unavailable. Please try again in a moment.",
    retryLabel: "Try again",
  },
} as const satisfies AuthContent;
