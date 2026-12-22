import indigoLinenKurtaImg from '../../assets/images/dashboard/indigo-linen-kurta.png';
import handcraftedLeatherJuttisImg from '../../assets/images/dashboard/handcrafted-leather-juttis.png';
import merinoWovenShawlImg from '../../assets/images/dashboard/merino-woven-shawl.png';
import brushedBrassTableLampImg from '../../assets/images/dashboard/brushed-brass-table-lamp.png';

export const DASHBOARD_DEMO_KPIS = [
  {
    id: 'revenue',
    label: 'Total Revenue',
    mobileLabel: 'Total Revenue',
    value: '$142,890',
    mobileValue: '$142.8k',
    delta: '+14.2%',
    deltaTone: 'success',
    subtext: 'vs. previous 30 days',
    mobileDelta: '+14.2% vs 30d',
    icon: 'dashboard-total-revenue',
  },
  {
    id: 'orders',
    label: 'Total Orders',
    mobileLabel: 'Total Orders',
    value: '1,842',
    mobileValue: '1,842',
    delta: '+8.7%',
    deltaTone: 'success',
    subtext: '18 awaiting fulfillment',
    mobileDelta: '18 pending',
    icon: 'dashboard-total-orders',
  },
  {
    id: 'products',
    label: 'Total Products',
    mobileLabel: 'Products',
    value: '468',
    mobileValue: '468',
    delta: '4 low stock',
    deltaTone: 'warning',
    subtext: 'across 14 categories',
    mobileDelta: '4 low stock',
    icon: 'dashboard-total-products',
  },
  {
    id: 'customers',
    label: 'Total Customers',
    mobileLabel: 'Customers',
    value: '9,415',
    mobileValue: '9,415',
    delta: '+11.4%',
    deltaTone: 'success',
    subtext: '64% repeat buyers',
    mobileDelta: '+11.4%',
    icon: 'dashboard-total-customers',
  },
];

export const DASHBOARD_DEMO_CHANNELS = [
  { name: 'Direct Storefront', share: 68, barClass: 'bg-brand' },
  { name: 'Mobile Web', share: 22, barClass: 'bg-info' },
  { name: 'Wholesale B2B', share: 10, barClass: 'bg-success' },
];

export const DASHBOARD_DEMO_ACTIVITY = [
  {
    id: 'act-1',
    title: 'Order #MW-88412 marked as shipped',
    meta: '12 mins ago · Meera Singh',
    dotClass: 'bg-success',
  },
  {
    id: 'act-2',
    title: 'Updated stock for Indigo Cotton Kurta',
    meta: '48 mins ago · Vikram Rathore',
    dotClass: 'bg-brand',
  },
  {
    id: 'act-3',
    title: 'Low stock alert on Brass Table Lamp',
    meta: '2 hrs ago · Inventory Monitor',
    dotClass: 'bg-warning',
  },
];

export const DASHBOARD_DEMO_ORDERS = [
  {
    id: '#MW-88412',
    customer: 'Aarav Rathore',
    meta: '3 items · Dec 9',
    status: 'Shipped',
    statusVariant: 'success',
    total: '$284.00',
  },
  {
    id: '#MW-88411',
    customer: 'Nandini Kapoor',
    meta: '1 item · Dec 9',
    status: 'Processing',
    statusVariant: 'info',
    total: '$118.50',
  },
  {
    id: '#MW-88410',
    customer: 'Rohan Malhotra',
    meta: '2 items · Dec 9',
    status: 'Pending',
    statusVariant: 'warning',
    total: '$196.00',
  },
  {
    id: '#MW-88409',
    customer: 'Priya Sharma',
    meta: '4 items · Dec 8',
    status: 'Delivered',
    statusVariant: 'success',
    total: '$412.00',
  },
];

export const DASHBOARD_DEMO_TOP_PRODUCTS = [
  {
    id: 'top-1',
    name: 'Indigo Linen Kurta',
    sku: 'MW-KRT-104',
    soldLabel: '312 sold',
    revenue: '$21,216',
    image: indigoLinenKurtaImg,
  },
  {
    id: 'top-2',
    name: 'Handcrafted Leather Juttis',
    sku: 'MW-FTW-209',
    soldLabel: '248 sold',
    revenue: '$19,344',
    image: handcraftedLeatherJuttisImg,
  },
  {
    id: 'top-3',
    name: 'Merino Woven Shawl',
    sku: 'MW-ACC-087',
    soldLabel: '164 sold',
    revenue: '$15,416',
    image: merinoWovenShawlImg,
  },
];

export const DASHBOARD_DEMO_LOW_STOCK = [
  {
    id: 'low-1',
    name: 'Brushed Brass Table Lamp',
    sku: 'MW-HOM-031',
    remainingLabel: '4 left',
    badgeVariant: 'warning',
    image: brushedBrassTableLampImg,
  },
  {
    id: 'low-2',
    name: 'Tan Leather Juttis (Size 9)',
    sku: 'MW-FTW-209-9',
    remainingLabel: '0 left',
    badgeVariant: 'error',
    image: handcraftedLeatherJuttisImg,
  },
];

export const DASHBOARD_QUICK_ACTIONS = [
  {
    id: 'add-product',
    title: 'Add Product',
    description: 'Create SKU & variants',
    icon: 'dashboard-add-product',
    to: '/addproduct',
    available: true,
  },
  {
    id: 'category-tree',
    title: 'Category Tree',
    description: 'Manage 3-level hierarchy',
    icon: 'dashboard-category-tree',
    to: '/viewtopcategory',
    available: true,
  },
  {
    id: 'fulfill-orders',
    title: 'Fulfill Orders',
    description: '18 pending shipments',
    icon: 'dashboard-fulfill-orders',
    to: null,
    available: false,
  },
  {
    id: 'roles-access',
    title: 'Roles & Access',
    description: 'Staff permissions',
    icon: 'dashboard-roles-access',
    to: null,
    available: false,
  },
];
