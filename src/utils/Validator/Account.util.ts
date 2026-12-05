export const ACCOUNT_NAME_MAX_LENGTH = 30;
export const ACCOUNT_UID_MAX_LENGTH = 36;

export interface AccountNameChecks {
  nameRequired: boolean;
  nameMaxLength: boolean;
}

export interface AccountUidChecks {
  uidValidFormat: boolean;
}

export function getAccountNameChecks(name: string): AccountNameChecks {
  const trimmed = name.trim();
  return {
    nameRequired: trimmed.length > 0,
    nameMaxLength: trimmed.length <= ACCOUNT_NAME_MAX_LENGTH,
  };
}

export function getAccountNameError(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "Account name is required";
  if (trimmed.length > ACCOUNT_NAME_MAX_LENGTH)
    return "Account name must be 30 characters or less";
  return "";
}

export function getAccountUidChecks(uid: string): AccountUidChecks {
  const trimmed = uid.trim();
  return {
    uidValidFormat:
      trimmed.length === 0 || trimmed.length <= ACCOUNT_UID_MAX_LENGTH,
  };
}

export function getAccountUidError(uid: string): string {
  const trimmed = uid.trim();
  if (trimmed && trimmed.length > ACCOUNT_UID_MAX_LENGTH)
    return "Account UID must not be above 36 characters";
  return "";
}
