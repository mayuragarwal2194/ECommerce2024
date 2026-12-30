const PERMISSION_GROUPS = Object.freeze([
  Object.freeze({
    group: 'products',
    label: 'Products',
    permissions: Object.freeze([
      Object.freeze({
        key: 'products.view',
        label: 'View Products',
        description: 'View product catalog and details in admin.',
      }),
      Object.freeze({
        key: 'products.create',
        label: 'Create Products',
        description: 'Create new products and variants.',
      }),
      Object.freeze({
        key: 'products.update',
        label: 'Update Products',
        description: 'Edit existing products and variants.',
      }),
      Object.freeze({
        key: 'products.delete',
        label: 'Delete Products',
        description: 'Delete products and associated media.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'categories',
    label: 'Categories',
    permissions: Object.freeze([
      Object.freeze({
        key: 'categories.view',
        label: 'View Categories',
        description: 'View product categories.',
      }),
      Object.freeze({
        key: 'categories.create',
        label: 'Create Categories',
        description: 'Create product categories.',
      }),
      Object.freeze({
        key: 'categories.update',
        label: 'Update Categories',
        description: 'Edit product categories.',
      }),
      Object.freeze({
        key: 'categories.delete',
        label: 'Delete Categories',
        description: 'Move product categories to Trash or delete unreferenced leaf categories.',
      }),
      Object.freeze({
        key: 'categories.permanent_delete',
        label: 'Permanently Delete Categories',
        description: 'Irreversibly delete trashed categories that have zero remaining dependencies.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'navigation',
    label: 'Navigation',
    permissions: Object.freeze([
      Object.freeze({
        key: 'navigation.view',
        label: 'View Navigation',
        description: 'View storefront navigation menus and items.',
      }),
      Object.freeze({
        key: 'navigation.manage',
        label: 'Manage Navigation',
        description: 'Create, update, reorder, and delete navigation menus and items.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'pages',
    label: 'CMS Pages',
    permissions: Object.freeze([
      Object.freeze({
        key: 'pages.view',
        label: 'View Pages',
        description: 'View CMS content pages.',
      }),
      Object.freeze({
        key: 'pages.manage',
        label: 'Manage Pages',
        description: 'Create, edit, publish, archive, and delete CMS content pages.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'coupons',
    label: 'Coupons',
    permissions: Object.freeze([
      Object.freeze({
        key: 'coupons.view',
        label: 'View Coupons',
        description: 'View discount coupons.',
      }),
      Object.freeze({
        key: 'coupons.manage',
        label: 'Manage Coupons',
        description: 'Create, update, and delete discount coupons.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'shipping',
    label: 'Shipping',
    permissions: Object.freeze([
      Object.freeze({
        key: 'shipping.view',
        label: 'View Shipping Rules',
        description: 'View shipping rules and charges.',
      }),
      Object.freeze({
        key: 'shipping.manage',
        label: 'Manage Shipping Rules',
        description: 'Create, update, and delete shipping rules.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'sizes',
    label: 'Sizes',
    permissions: Object.freeze([
      Object.freeze({
        key: 'sizes.view',
        label: 'View Sizes',
        description: 'View product size options.',
      }),
      Object.freeze({
        key: 'sizes.manage',
        label: 'Manage Sizes',
        description: 'Create and manage product size options.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'reviews',
    label: 'Reviews',
    permissions: Object.freeze([
      Object.freeze({
        key: 'reviews.view',
        label: 'View Reviews',
        description: 'View product reviews and moderation queue.',
      }),
      Object.freeze({
        key: 'reviews.approve',
        label: 'Approve Reviews',
        description: 'Approve pending reviews for public visibility.',
      }),
      Object.freeze({
        key: 'reviews.reject',
        label: 'Reject Reviews',
        description: 'Reject reviews so they remain hidden publicly.',
      }),
      Object.freeze({
        key: 'reviews.delete',
        label: 'Delete Reviews',
        description: 'Permanently delete reviews and associated media.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'admins',
    label: 'Admins',
    permissions: Object.freeze([
      Object.freeze({
        key: 'admins.view',
        label: 'View Admins',
        description: 'View internal administrator accounts.',
      }),
      Object.freeze({
        key: 'admins.create',
        label: 'Create Admins',
        description: 'Create new internal administrator accounts.',
      }),
      Object.freeze({
        key: 'admins.manage',
        label: 'Manage Admins',
        description: 'Update administrator status, roles, and permission overrides.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'roles',
    label: 'Roles',
    permissions: Object.freeze([
      Object.freeze({
        key: 'roles.view',
        label: 'View Roles',
        description: 'View dynamic roles and assigned permissions.',
      }),
      Object.freeze({
        key: 'roles.create',
        label: 'Create Roles',
        description: 'Create new dynamic administrator roles.',
      }),
      Object.freeze({
        key: 'roles.manage',
        label: 'Manage Roles',
        description: 'Edit, activate/deactivate, and delete dynamic roles.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'auditLogs',
    label: 'Audit Logs',
    permissions: Object.freeze([
      Object.freeze({
        key: 'auditLogs.view',
        label: 'View Audit Logs',
        description: 'View administrative security and activity audit logs.',
      }),
    ]),
  }),
  Object.freeze({
    group: 'contacts',
    label: 'Contacts',
    permissions: Object.freeze([
      Object.freeze({
        key: 'contacts.view',
        label: 'View Contact Submissions',
        description: 'View customer contact form submissions and details.',
      }),
      Object.freeze({
        key: 'contacts.manage',
        label: 'Manage Contact Submissions',
        description: 'Update contact submission status, admin notes, and delete submissions.',
      }),
    ]),
  }),
]);

const PERMISSIONS = Object.freeze(
  PERMISSION_GROUPS.flatMap((group) =>
    group.permissions.map((perm) =>
      Object.freeze({
        ...perm,
        group: group.group,
        groupLabel: group.label,
      })
    )
  )
);

const PERMISSION_KEYS = Object.freeze(PERMISSIONS.map((perm) => perm.key));
const PERMISSION_SET = new Set(PERMISSION_KEYS);

const isValidPermission = (key) => typeof key === 'string' && PERMISSION_SET.has(key);

module.exports = {
  PERMISSION_GROUPS,
  PERMISSIONS,
  PERMISSION_KEYS,
  PERMISSION_SET,
  isValidPermission,
};
