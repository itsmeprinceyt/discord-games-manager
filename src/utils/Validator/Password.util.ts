export const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d@$!%*#?&]{8,}$/;

export interface PasswordChecks {
  minLength: boolean;
  hasUpperCase: boolean;
  hasLowerCase: boolean;
  hasNumber: boolean;
  hasSpecialChar: boolean;
}

export const EMPTY_PASSWORD_CHECKS: PasswordChecks = {
  minLength: false,
  hasUpperCase: false,
  hasLowerCase: false,
  hasNumber: false,
  hasSpecialChar: false,
};

export function getPasswordChecks(value: string): PasswordChecks {
  return {
    minLength: value.length >= 8,
    hasUpperCase: /[A-Z]/.test(value),
    hasLowerCase: /[a-z]/.test(value),
    hasNumber: /[0-9]/.test(value),
    hasSpecialChar: /[!@#$%^&*(),.?":{}|<>]/.test(value),
  };
}

/** Returns the first validation error, or "" when the password is acceptable. */
export function getPasswordError(value: string): string {
  if (value.length < 8) return "Password must be at least 8 characters";
  if (!PASSWORD_REGEX.test(value))
    return "Must contain at least one letter and one number";
  return "";
}

export function arePasswordChecksValid(checks: PasswordChecks): boolean {
  return Object.values(checks).every(Boolean);
}
