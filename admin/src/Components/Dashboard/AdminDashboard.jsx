import { Link } from 'react-router-dom';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import StitchIcon from '../../assets/icons/StitchIcon';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../UI';
import {
  DASHBOARD_DEMO_ACTIVITY,
  DASHBOARD_DEMO_CHANNELS,
  DASHBOARD_DEMO_KPIS,
  DASHBOARD_DEMO_LOW_STOCK,
  DASHBOARD_DEMO_ORDERS,
  DASHBOARD_DEMO_TOP_PRODUCTS,
  DASHBOARD_QUICK_ACTIONS,
} from './dashboardDemoData';

const DELTA_TONE_CLASSES = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
};

const ORDER_STATUS_TEXT_CLASSES = {
  success: 'text-success',
  info: 'text-info',
  warning: 'text-warning',
};

const AdminDashboard = () => {
  const { hasPermission } = useAdminAuth();
  const canCreateProduct = hasPermission('products.create');

  return (
    <div className="space-y-6">
      {/* Page Title & Primary Action Bar */}
      <section className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="type-headline-lg text-text-primary">Store Overview</h2>
            <Badge variant="neutral">Demo preview</Badge>
          </div>
          <p className="type-body-md text-text-secondary mt-0.5">
            Daily revenue, order fulfillment, and inventory health across Marwar Shop.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="hidden sm:block">
            <Button
              variant="outline"
              aria-disabled="true"
              title="Date range filter coming soon"
              className="whitespace-nowrap cursor-not-allowed hover:bg-surface"
            >
              <StitchIcon name="calendar-today" className="h-[18px] w-[18px]" />
              Last 30 days
            </Button>
          </div>
          {canCreateProduct && (
            <Link to="/addproduct" className="w-full sm:w-auto">
              <Button className="w-full sm:w-auto">
                <StitchIcon name="add" className="h-[18px] w-[18px]" />
                Add Product
              </Button>
            </Link>
          )}
        </div>
      </section>

      {/* Overview Metrics (4 KPI Cards) */}
      <section aria-label="Overview metrics" className="grid grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6 items-stretch">
        {DASHBOARD_DEMO_KPIS.map((kpi) => {
          const deltaClass = DELTA_TONE_CLASSES[kpi.deltaTone] || 'text-text-secondary';
          return (
            <Card key={kpi.id} className="h-full">
              <CardContent className="flex h-full flex-col justify-between gap-3 p-4 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="type-label-md sm:hidden text-text-secondary">
                      {kpi.mobileLabel}
                    </h3>
                    <h3 className="hidden sm:block type-title-sm text-text-secondary">
                      {kpi.label}
                    </h3>
                    <p className="type-display-lg tabular-nums text-text-primary mt-1">
                      <span className="sm:hidden">{kpi.mobileValue}</span>
                      <span className="hidden sm:inline">{kpi.value}</span>
                    </p>
                  </div>
                  <span className="hidden sm:inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent-soft text-on-accent-soft">
                    <StitchIcon name={kpi.icon} className="h-5 w-5" />
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`type-label-sm sm:hidden tabular-nums ${deltaClass}`}>
                    {kpi.mobileDelta}
                  </span>
                  <span className={`hidden sm:inline type-label-md tabular-nums ${deltaClass}`}>
                    {kpi.delta}
                  </span>
                  <span className="hidden sm:inline type-body-sm text-text-secondary">
                    {kpi.subtext}
                  </span>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Analytics Row: Revenue Chart + Sales Performance & Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Revenue Overview & Order Trends */}
        <Card className="lg:col-span-8 flex flex-col justify-between">
          <CardContent className="flex h-full flex-col justify-between gap-5 p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="type-title-sm sm:hidden text-text-primary">Revenue Overview</h3>
                <h3 className="hidden sm:block type-headline-md text-text-primary">
                  Revenue Overview &amp; Order Trends
                </h3>
                <p className="type-body-sm text-text-secondary">
                  <span className="sm:hidden">Jul – Dec 2026</span>
                  <span className="hidden sm:inline">
                    Gross sales and completed order volume (Jul – Dec 2026)
                  </span>
                </p>
              </div>
              <span className="sm:hidden type-label-md text-primary tabular-nums">$142,890</span>
              <div className="hidden sm:flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-brand" aria-hidden="true" />
                  <span className="type-label-md text-text-muted">Revenue</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-text-secondary" aria-hidden="true" />
                  <span className="type-label-md text-text-muted">Orders</span>
                </div>
              </div>
            </div>

            <div className="w-full pt-1">
              <svg
                viewBox="0 0 680 220"
                className="w-full h-40 sm:h-56 overflow-visible"
                role="img"
                aria-label="Revenue trend chart from July to December"
              >
                <g className="stroke-border" strokeWidth="1">
                  <line x1="48" y1="20" x2="660" y2="20" strokeDasharray="3 3" />
                  <line x1="48" y1="68" x2="660" y2="68" strokeDasharray="3 3" />
                  <line x1="48" y1="116" x2="660" y2="116" strokeDasharray="3 3" />
                  <line x1="48" y1="164" x2="660" y2="164" />
                </g>
                <g className="fill-text-secondary font-mono text-[11px]">
                  <text x="0" y="24">$160k</text>
                  <text x="0" y="72">$120k</text>
                  <text x="0" y="120">$80k</text>
                  <text x="0" y="168">$40k</text>
                </g>
                <path
                  d="M68,136 L186,112 L304,122 L422,76 L540,56 L652,32 L652,164 L68,164 Z"
                  className="fill-accent-soft opacity-60"
                />
                <path
                  d="M68,148 L186,138 L304,132 L422,108 L540,98 L652,82"
                  fill="none"
                  className="stroke-text-secondary"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                  strokeLinecap="round"
                />
                <path
                  d="M68,136 L186,112 L304,122 L422,76 L540,56 L652,32"
                  fill="none"
                  className="stroke-brand"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <g className="fill-surface stroke-brand" strokeWidth="2.5">
                  <circle cx="68" cy="136" r="4" />
                  <circle cx="186" cy="112" r="4" />
                  <circle cx="304" cy="122" r="4" />
                  <circle cx="422" cy="76" r="4" />
                  <circle cx="540" cy="56" r="4" />
                  <circle cx="652" cy="32" r="5" />
                </g>
                <g className="fill-text-secondary font-sans text-[12px]" textAnchor="middle">
                  <text x="68" y="192">Jul</text>
                  <text x="186" y="192">Aug</text>
                  <text x="304" y="192">Sep</text>
                  <text x="422" y="192">Oct</text>
                  <text x="540" y="192">Nov</text>
                  <text x="652" y="192">Dec</text>
                </g>
              </svg>
            </div>
          </CardContent>
        </Card>

        {/* Sales Performance & Recent Activity */}
        <Card className="lg:col-span-4 flex flex-col justify-between">
          <CardContent className="flex h-full flex-col justify-between gap-5 p-4 sm:p-6">
            <div>
              <h3 className="type-headline-md text-text-primary">Sales Performance</h3>
              <p className="type-body-sm text-text-secondary mb-4">
                Revenue share by sales channel
              </p>
              <div className="flex flex-col gap-3">
                {DASHBOARD_DEMO_CHANNELS.map((channel) => (
                  <div key={channel.name}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="type-label-md text-text-primary">{channel.name}</span>
                      <span className="type-mono-sm text-text-secondary tabular-nums">
                        {channel.share}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className={`h-full rounded-full ${channel.barClass}`}
                        style={{ width: `${channel.share}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border-t border-border pt-4">
              <h4 className="type-title-sm text-text-primary mb-3">Recent Activity</h4>
              <ul className="flex flex-col gap-3">
                {DASHBOARD_DEMO_ACTIVITY.map((item) => (
                  <li key={item.id} className="flex items-start gap-2.5">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.dotClass}`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="type-body-sm text-text-primary">{item.title}</p>
                      <span className="type-mono-sm text-text-secondary">{item.meta}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Operations Row: Recent Orders + Top Selling & Low Stock */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Recent Orders */}
        <div className="lg:col-span-7">
          {/* Desktop / Tablet Table */}
          <div className="hidden sm:block">
            <Card className="overflow-hidden">
              <CardHeader className="flex items-center justify-between gap-3 px-6 py-4">
                <div>
                  <h3 className="type-headline-md text-text-primary">Recent Orders</h3>
                  <p className="type-body-sm text-text-secondary">
                    Latest customer transactions requiring review
                  </p>
                </div>
                <span
                  className="type-label-md text-text-muted cursor-not-allowed"
                  title="Orders module not yet enabled"
                >
                  View all orders
                </span>
              </CardHeader>
              <Table containerClassName="border-0 rounded-none">
                <TableHeader>
                  <TableRow variant="standard">
                    <TableHead>Order ID</TableHead>
                    <TableHead>Customer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead numeric>Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {DASHBOARD_DEMO_ORDERS.map((order) => (
                    <TableRow key={order.id} variant="interactive">
                      <TableCell className="type-mono-md tabular-nums whitespace-nowrap">
                        {order.id}
                      </TableCell>
                      <TableCell>
                        <span className="block type-body-md text-text-primary">
                          {order.customer}
                        </span>
                        <span className="type-body-sm text-text-secondary">{order.meta}</span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge variant={order.statusVariant} dot>
                          {order.status}
                        </Badge>
                      </TableCell>
                      <TableCell numeric className="font-medium whitespace-nowrap">
                        {order.total}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </div>

          {/* Mobile Orders Card List */}
          <Card className="sm:hidden">
            <CardContent className="flex flex-col gap-3 p-4">
              <div className="flex items-center justify-between">
                <h3 className="type-title-sm text-text-primary">Recent Orders</h3>
                <span className="type-label-md text-text-muted">View all</span>
              </div>
              <ul className="divide-y divide-border">
                {DASHBOARD_DEMO_ORDERS.slice(0, 3).map((order) => {
                  const statusTextClass =
                    ORDER_STATUS_TEXT_CLASSES[order.statusVariant] || 'text-text-secondary';
                  return (
                    <li
                      key={order.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div>
                        <span className="block type-mono-md text-text-primary tabular-nums">
                          {order.id}
                        </span>
                        <span className="type-body-sm text-text-secondary">
                          {order.customer} · {order.meta.split(' · ')[0]}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="block type-body-md text-text-primary tabular-nums">
                          {order.total}
                        </span>
                        <span className={`type-label-sm ${statusTextClass}`}>
                          {order.status}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Top Selling Products + Low Stock Products */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {/* Top Selling Products */}
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <h3 className="type-headline-md text-text-primary">Top Selling Products</h3>
                <span className="type-label-md text-text-secondary">Last 30 days</span>
              </div>
              <ul className="divide-y divide-border">
                {DASHBOARD_DEMO_TOP_PRODUCTS.map((product) => (
                  <li key={product.id} className="flex items-center gap-3 py-2.5">
                    <img
                      src={product.image}
                      alt={product.name}
                      className="h-11 w-11 shrink-0 rounded-md border border-border object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="type-title-sm text-text-primary truncate">{product.name}</p>
                      <span className="type-mono-sm text-text-secondary">
                        {product.sku} · {product.soldLabel}
                      </span>
                    </div>
                    <span className="type-body-md font-medium text-text-primary tabular-nums">
                      {product.revenue}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          {/* Low Stock Products */}
          <Card>
            <CardContent className="flex flex-col gap-3 p-4 sm:p-6">
              <div className="flex items-center justify-between">
                <h3 className="type-title-sm sm:hidden text-text-primary">Low Stock Alerts</h3>
                <h3 className="hidden sm:block type-headline-md text-text-primary">
                  Low Stock Products
                </h3>
                <Link to="/viewproduct" className="type-label-md text-primary hover:underline">
                  <span className="sm:hidden">Inventory</span>
                  <span className="hidden sm:inline">Manage inventory</span>
                </Link>
              </div>
              <ul className="divide-y divide-border">
                {DASHBOARD_DEMO_LOW_STOCK.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.image}
                        alt={item.name}
                        className="h-10 w-10 shrink-0 rounded-md border border-border object-cover"
                      />
                      <div className="min-w-0">
                        <p className="type-body-md text-text-primary truncate">{item.name}</p>
                        <span className="type-mono-sm text-text-secondary">{item.sku}</span>
                      </div>
                    </div>
                    <Badge variant={item.badgeVariant} numeric className="shrink-0">
                      {item.remainingLabel}
                    </Badge>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-label="Quick actions" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {DASHBOARD_QUICK_ACTIONS.map((action) => {
          const inner = (
            <>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-accent-soft text-on-accent-soft">
                <StitchIcon name={action.icon} className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="type-title-sm text-text-primary">{action.title}</h3>
                  {!action.available && (
                    <Badge variant="neutral" className="shrink-0">
                      Soon
                    </Badge>
                  )}
                </div>
                <p className="type-body-sm text-text-secondary">{action.description}</p>
              </div>
            </>
          );

          if (action.available && action.to) {
            return (
              <Link
                key={action.id}
                to={action.to}
                className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4 transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {inner}
              </Link>
            );
          }

          return (
            <div
              key={action.id}
              aria-disabled="true"
              title="Feature not yet available"
              className="flex items-center gap-3 rounded-lg border border-border bg-surface/70 p-4 opacity-75 cursor-not-allowed"
            >
              {inner}
            </div>
          );
        })}
      </section>
    </div>
  );
};

export default AdminDashboard;
