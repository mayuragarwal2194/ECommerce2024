import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import { Badge, Button, Card, CardContent, CardHeader, ErrorAlert, Input } from '../UI';

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const AdminProfile = () => {
  const { admin, effectivePermissions, changePassword } = useAdminAuth();
  const { hash } = useLocation();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (hash === '#change-password') {
      const target = document.getElementById('change-password');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [hash]);

  const roleLabel = admin?.isSuperadmin
    ? 'Superadmin'
    : admin?.role?.name || 'No role assigned';

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setErrorMessage('');
    setSuccessMessage('');

    if (!currentPassword.trim()) {
      setErrorMessage('Please enter your current password.');
      return;
    }
    if (!newPassword.trim()) {
      setErrorMessage('Please enter a new password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await changePassword({ currentPassword, newPassword });
      const msg = result?.message || 'Password updated successfully.';
      setSuccessMessage(msg);
      toast.success(msg);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to update password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <ToastContainer position="top-right" autoClose={3000} />

      <section className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="type-headline-lg text-text-primary">My Profile</h2>
          <p className="mt-0.5 type-body-md text-text-secondary">
            View your administrator account details, role permissions, and update your password.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant={admin?.isSuperadmin ? 'info' : 'neutral'}>{roleLabel}</Badge>
          <Badge variant={admin?.isActive ? 'success' : 'danger'}>
            {admin?.isActive ? 'Active' : 'Inactive'}
          </Badge>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Account Details (Read-Only) */}
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-border px-6 py-4">
            <h3 className="type-title-md text-text-primary">Account Details</h3>
          </CardHeader>
          <CardContent className="p-6 space-y-5">
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <dt className="type-label-sm text-text-secondary">Name</dt>
                <dd className="mt-1 type-body-md text-text-primary font-medium">
                  {admin?.name || '—'}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Email</dt>
                <dd className="mt-1 type-body-md text-text-primary break-all">
                  {admin?.email || '—'}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Role</dt>
                <dd className="mt-1 type-body-md text-text-primary">{roleLabel}</dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Superadmin</dt>
                <dd className="mt-1 type-body-md text-text-primary">
                  {admin?.isSuperadmin ? 'Yes (Protected Superadmin)' : 'No'}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Account Status</dt>
                <dd className="mt-1">
                  <Badge variant={admin?.isActive ? 'success' : 'danger'}>
                    {admin?.isActive ? 'Active' : 'Deactivated'}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Account ID</dt>
                <dd className="mt-1 type-mono-sm text-text-secondary break-all">
                  {admin?.id || '—'}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Last Login</dt>
                <dd className="mt-1 type-body-sm text-text-secondary">
                  {formatDateTime(admin?.lastLoginAt)}
                </dd>
              </div>
              <div>
                <dt className="type-label-sm text-text-secondary">Created At</dt>
                <dd className="mt-1 type-body-sm text-text-secondary">
                  {formatDateTime(admin?.createdAt)}
                </dd>
              </div>
            </dl>

            <div className="border-t border-border pt-4">
              <p className="type-label-sm text-text-secondary mb-2">
                Effective Permissions ({effectivePermissions.length})
              </p>
              {effectivePermissions.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {effectivePermissions.map((perm) => (
                    <Badge key={perm} variant="neutral" className="type-mono-sm">
                      {perm}
                    </Badge>
                  ))}
                </div>
              ) : (
                <p className="type-body-sm text-text-muted">No permissions assigned.</p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Change Password */}
        <Card id="change-password" className="lg:col-span-5">
          <CardHeader className="border-b border-border px-6 py-4">
            <h3 className="type-title-md text-text-primary">Change Password</h3>
          </CardHeader>
          <CardContent className="p-6">
            <form onSubmit={handlePasswordSubmit} className="space-y-4" noValidate>
              {errorMessage && (
                <ErrorAlert
                  title="Password update failed"
                  message={errorMessage}
                  onDismiss={() => setErrorMessage('')}
                />
              )}
              {successMessage && (
                <div
                  role="status"
                  className="rounded-lg border border-success/30 bg-success-soft px-4 py-3 type-body-sm text-success"
                >
                  {successMessage}
                </div>
              )}

              <Input
                label="Current Password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={submitting}
                required
              />

              <Input
                label="New Password"
                type="password"
                autoComplete="new-password"
                helperText="Min 8 characters with uppercase, lowercase, number, and symbol."
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={submitting}
                required
              />

              <Input
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={submitting}
                required
              />

              <Button type="submit" loading={submitting} disabled={submitting} className="w-full">
                {submitting ? 'Updating Password...' : 'Update Password'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default AdminProfile;
