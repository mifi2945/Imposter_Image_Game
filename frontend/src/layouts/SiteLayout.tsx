import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChaosFrame } from '~/components/Chaos/ChaosFrame';
import { SiteHeader } from '~/components/SiteHeader/SiteHeader';
import { useAppSelector } from '~/hooks';

export function SiteLayout() {
  const accessToken = useAppSelector((state) => state.auth.accessToken);
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isCredentialsRoute = pathname === '/' || pathname === '/credentials';
  const shouldRedirect =
    (!accessToken && !isCredentialsRoute) || (accessToken && isCredentialsRoute);

  useEffect(() => {
    if (!accessToken && !isCredentialsRoute) {
      void navigate('/credentials', { replace: true });
    } else if (accessToken && isCredentialsRoute) {
      void navigate('/lobbies', { replace: true });
    }
  }, [accessToken, isCredentialsRoute, navigate]);

  if (shouldRedirect) {
    return null;
  }

  return (
    <ChaosFrame>
      <SiteHeader />
      <Outlet />
    </ChaosFrame>
  );
}
