const { PERMISSION_KEYS, isValidPermission } = require('../config/permissions');

/**
 * Checks one permission for one Admin
 * Resolve whether an Admin has a specific permission following strict precedence:
 * 1. Missing or inactive Admin -> deny
 * 2. isSuperadmin === true -> allow all valid catalog permissions
 * 3. Explicit deny override -> deny
 * 4. Explicit grant override -> allow
 * 5. Active assigned Role contains permission -> allow
 * 6. Default -> deny
 */
const hasPermission = (admin, permissionKey) => {
  if (!admin || !admin.isActive) {
    return false;
  }

  if (!isValidPermission(permissionKey)) {
    return false;
  }

  if (admin.isSuperadmin === true) {
    return true;
  }

  const denyList = Array.isArray(admin.permissionOverrides?.deny)
    ? admin.permissionOverrides.deny
    : [];
  if (denyList.includes(permissionKey)) {
    return false;
  }

  const grantList = Array.isArray(admin.permissionOverrides?.grant)
    ? admin.permissionOverrides.grant
    : [];
  if (grantList.includes(permissionKey)) {
    return true;
  }

  const role = admin.role;
  if (
    role &&
    typeof role === 'object' &&
    role.isActive === true &&
    Array.isArray(role.permissions) &&
    role.permissions.includes(permissionKey)
  ) {
    return true;
  }

  return false;
};

/**
 * Resolve the full list of effective catalog permissions for an Admin. (Gets all permissions an Admin currently has)
 */
const resolveEffectivePermissions = (admin) => {
  if (!admin || !admin.isActive) {
    return [];
  }

  if (admin.isSuperadmin === true) {
    return [...PERMISSION_KEYS];
  }

  return PERMISSION_KEYS.filter((key) => hasPermission(admin, key));
};

/**
 * Validate and deduplicate an array of catalog permission keys. (Validates an array of permission keys)
 */
const validatePermissionList = (permissions) => {
  if (!Array.isArray(permissions)) {
    return { valid: false, message: 'Permissions must be an array.' };
  }

  const unknown = permissions.filter((key) => !isValidPermission(key));
  if (unknown.length > 0) {
    return {
      valid: false,
      message: `Unknown permission key(s): ${unknown.join(', ')}`,
    };
  }

  return {
    valid: true,
    permissions: Array.from(new Set(permissions)),
  };
};

/**
 * Validate permissionOverrides ({ grant: [], deny: [] }).
 * Rejects unknown keys and any key present in both grant and deny.
 */
const validatePermissionOverrides = (overrides) => {
  if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) {
    return { valid: false, message: 'permissionOverrides must be an object.' };
  }

  const rawGrant = overrides.grant !== undefined ? overrides.grant : [];
  const rawDeny = overrides.deny !== undefined ? overrides.deny : [];

  const grantCheck = validatePermissionList(rawGrant);
  if (!grantCheck.valid) {
    return { valid: false, message: `Invalid grant overrides: ${grantCheck.message}` };
  }

  const denyCheck = validatePermissionList(rawDeny);
  if (!denyCheck.valid) {
    return { valid: false, message: `Invalid deny overrides: ${denyCheck.message}` };
  }

  const denySet = new Set(denyCheck.permissions);
  const overlap = grantCheck.permissions.filter((key) => denySet.has(key));
  if (overlap.length > 0) {
    return {
      valid: false,
      message: `Permission(s) cannot be in both grant and deny: ${overlap.join(', ')}`,
    };
  }

  return {
    valid: true,
    overrides: {
      grant: grantCheck.permissions,
      deny: denyCheck.permissions,
    },
  };
};

const findExceedingPermissions = (actorAdmin, permissionKeys = []) => {
  if (!actorAdmin || actorAdmin.isSuperadmin === true) {
    return [];
  }
  if (!Array.isArray(permissionKeys)) {
    return [];
  }
  return permissionKeys.filter((key) => !hasPermission(actorAdmin, key));
};

module.exports = {
  hasPermission,
  resolveEffectivePermissions,
  validatePermissionList,
  validatePermissionOverrides,
  findExceedingPermissions,
};
