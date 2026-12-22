/* eslint-disable react/prop-types */
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAdminAuth } from '../../Context/AdminAuthContext';
import { Button, Card, CardContent, LoadingSpinner } from '../UI';

const RequireAdminAuth = ({
  children,
  requiredPermission,
  requiredAnyPermissions,
}) => {
  const { isAuthenticated, authLoading, hasPermission, hasAnyPermission } = useAdminAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
        <LoadingSpinner size="lg" label="Verifying admin session..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const hasSingle = requiredPermission ? hasPermission(requiredPermission) : true;
  const hasAny =
    Array.isArray(requiredAnyPermissions) && requiredAnyPermissions.length > 0
      ? hasAnyPermission(requiredAnyPermissions)
      : true;

  if (!hasSingle || !hasAny) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardContent className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
              <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                lock
              </span>
            </div>
            <div className="space-y-1">
              <h2 className="type-title-md text-text-primary">Access Denied</h2>
              <p className="type-body-sm text-text-secondary">
                Your account does not have permission to view this section.
              </p>
            </div>
            <Link to="/">
              <Button variant="outline">Back to Dashboard</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return children;
};

export default RequireAdminAuth;
