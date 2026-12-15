import { useEffect, useRef, lazy, Suspense } from 'react';
import { useDispatch } from 'react-redux';
import { setCredentials, logOut } from './redux/slices/authSlice';
import { getProfile } from './redux/slices/adminApi';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { YANDEX_METRIKA_ID } from './utils/yandexMetrika';
import Header from './components/Header/Header';
import Footer from './components/Footer/Footer';
import Home from './pages/Home/Home';
import Contacts from './pages/Contacts/Contacts';
import WebsiteCategoryProductsPage from './pages/Home/WebsiteCategoryProductsPage/WebsiteCategoryProductsPage';
import LandingNotFound from './pages/Home/LandingNotFound/LandingNotFound';
import Baths from './pages/Baths/Baths';
import Booking from './pages/Booking/Booking';
import BathsCard from './pages/Baths/BathsCard/BathsCard';
import PromotionsPage from './pages/Promotions/PromotionsPage';
import AdminLogin from './pages/Admin/AdminLogin/AdminLogin';
import PrivateRoute from './components/PrivateRoute';
import Admin from './pages/Admin/Admin';
import AdminMobileHomeRedirect from './components/Admin/AdminMobileHomeRedirect';
import RoleBasedRoute from './pages/Admin/Company/RoleBasedRoute/RoleBasedRoute';
import { MOBILE_HOME_PATH } from './config/adminNavConfig';
import { Toaster } from 'react-hot-toast';

const AdminReservations = lazy(() => import('./pages/Admin/Reservations/AdminReservationsNew'));
const AdminBookings = lazy(() => import('./pages/Admin/AdminBookings/AdminBookings'));
const AdminBathsList = lazy(() => import('./pages/Admin/AdminBaths/AdminBathsList'));
const BathForm = lazy(() => import('./pages/Admin/AdminBaths/BathForm'));
const DocumentEntrance = lazy(() => import('./pages/Admin/Documents/DocumentsEntrance/DocumentEntrance'));
const ReceiveEntrance = lazy(() => import('./pages/Admin/Documents/DocumentsEntrance/ReceiveEntrance'));
const WriteOffs = lazy(() => import('./pages/Admin/Documents/DocumentsWriteOff/WriteOffs'));
const WriteOffCreate = lazy(() => import('./pages/Admin/Documents/DocumentsWriteOff/WriteOffCreate'));
const ProductRequestsList = lazy(() => import('./pages/Admin/Documents/ProductRequests/ProductRequestsList'));
const AddProductRequest = lazy(() => import('./pages/Admin/Documents/ProductRequests/AddProductRequest'));
const ProductRequestReview = lazy(() => import('./pages/Admin/Documents/ProductRequests/ProductRequestReview'));
const Storage = lazy(() => import('./pages/Admin/Storage/Storage'));
const Product = lazy(() => import('./pages/Admin/Storage/Product'));
const AddStorageProduct = lazy(() => import('./pages/Admin/Storage/AddStorageProduct'));
const DocumentsRealization = lazy(() => import('./pages/Admin/Documents/DocumentsRealization/DocumentsRealization'));
const Users = lazy(() => import('./pages/Admin/Company/Staffs/Users'));
const UserForm = lazy(() => import('./pages/Admin/Company/Staffs/UserForm'));
const Organization = lazy(() => import('./pages/Admin/Company/Organization/Organization'));
const AdminDashboard = lazy(() => import('./pages/Admin/AdminDashboard'));
const PasswordResetRequest = lazy(() => import('./pages/Admin/AdminLogin/PasswordResetRequest'));
const PasswordResetVerify = lazy(() => import('./pages/Admin/AdminLogin/PasswordResetVerify'));
const PasswordResetComplete = lazy(() => import('./pages/Admin/AdminLogin/PasswordResetComplete'));
const AdministratorAuditPage = lazy(() => import('./pages/Admin/Administrator/AdministratorPageNew'));
const Roles = lazy(() => import('./pages/Admin/Company/Staffs/Roles/Roles'));
const Promotions = lazy(() => import('./pages/Admin/Promotions/Promotions'));
const SettingsPage = lazy(() => import('./pages/Admin/Settings/SettingsPage'));
const ReservationPrintDocument = lazy(() => import('./pages/Admin/Reservations/ReservationPrintDocument'));
const AdminNotFound = lazy(() => import('./pages/Admin/AdminNotFound/AdminNotFound'));
const Finance = lazy(() => import('./pages/Admin/Finance/Finance'));

const AdminPageFallback = () => (
  <div className="min-h-[40vh] flex items-center justify-center text-gray-500">Загрузка...</div>
);

const withAdminSuspense = (element) => (
  <Suspense fallback={<AdminPageFallback />}>{element}</Suspense>
);

const isPwaStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

function AppWithLayout() {
  const dispatch = useDispatch();
  const token = localStorage.getItem('access_token');
  const location = useLocation();
  const navigate = useNavigate();
  const hideHeader = location.pathname.startsWith('/admin');
  const metrikaInitialHit = useRef(true);

  useEffect(() => {
    if (isPwaStandalone() && location.pathname === '/') {
      navigate(MOBILE_HOME_PATH, { replace: true });
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (typeof window.ym !== 'function') return;
    if (metrikaInitialHit.current) {
      metrikaInitialHit.current = false;
      return;
    }
    window.ym(YANDEX_METRIKA_ID, 'hit', `${location.pathname}${location.search}`, {
      title: document.title,
    });
  }, [location.pathname, location.search]);

  useEffect(() => {
    const isAdminSessionRoute =
      location.pathname.startsWith('/admin') &&
      location.pathname !== '/admin/login' &&
      !location.pathname.startsWith('/admin/reset-password');

    if (token && isAdminSessionRoute) {
      getProfile()
        .then((res) => {
          dispatch(setCredentials({ access_token: token, user: res.data }));
        })
        .catch((err) => {
          if (err.response?.status === 401) {
            dispatch(logOut());
          }
        });
    }
  }, [dispatch, token, location.pathname]);

  return (
    <>
      <Toaster 
        position="top-center"
        reverseOrder={false}
        gutter={8}
        toastOptions={{
          duration: 4000,
          style: {
            background: '#333',
            color: '#fff',
            borderRadius: '12px',
            fontSize: '14px',
          },
          success: {
            style: {
              background: '#059669',
            },
          },
          error: {
            style: {
              background: '#dc2626',
            },
          },
        }}
      />
      {!hideHeader && <Header />}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/categories/:categoryId/products" element={<WebsiteCategoryProductsPage />} />
        <Route path="/baths" element={<Baths />} />
        <Route path="/baths/:slug" element={<BathsCard />} />
        <Route path="/promotions" element={<PromotionsPage />} />
        {/* Оставляем как резерв, но убираем из меню */}
        <Route path="/booking" element={<Booking />} />
        <Route path="/contacts" element={<Contacts />} />

        <Route path="/admin" element={
          <PrivateRoute>
            <Admin />
          </PrivateRoute>
        }>
          <Route index element={withAdminSuspense(
            <AdminMobileHomeRedirect>
              <AdminDashboard />
            </AdminMobileHomeRedirect>
          )} />
          <Route path="summary" element={withAdminSuspense(<AdminDashboard />)} />

          <Route path="administrator" element={<Navigate to="/admin/administrator/audit" replace />} />
          <Route path="administrator/audit" element={withAdminSuspense(<RoleBasedRoute adminOnly><AdministratorAuditPage /></RoleBasedRoute>)} />
          <Route path="administrator/roles" element={withAdminSuspense(<RoleBasedRoute adminOnly><Roles /></RoleBasedRoute>)} />
          <Route path="reservations" element={withAdminSuspense(<RoleBasedRoute requiredPermission="reservations:view"><AdminReservations /></RoleBasedRoute>)} />
          <Route path="reservations/print/:id" element={withAdminSuspense(<RoleBasedRoute requiredPermission="reservations:view"><ReservationPrintDocument /></RoleBasedRoute>)} />
          <Route path="bookings" element={withAdminSuspense(<RoleBasedRoute requiredPermission="bookings:view"><AdminBookings /></RoleBasedRoute>)} />
          <Route path="baths" element={withAdminSuspense(<RoleBasedRoute requiredPermission="baths:view"><AdminBathsList /></RoleBasedRoute>)} />
          <Route path="baths/add" element={withAdminSuspense(<RoleBasedRoute requiredPermission="baths:manage"><BathForm /></RoleBasedRoute>)} />
          <Route path="baths/edit/:id" element={withAdminSuspense(<RoleBasedRoute requiredPermission="baths:manage"><BathForm /></RoleBasedRoute>)} />
          <Route path="promotions" element={withAdminSuspense(<RoleBasedRoute requiredPermission="promotions:view"><Promotions /></RoleBasedRoute>)} />
          <Route path="documents/entrance" element={withAdminSuspense(<RoleBasedRoute requiredPermission="documents:view"><DocumentEntrance /></RoleBasedRoute>)} />
          <Route path="documents/entrance/receive" element={withAdminSuspense(<RoleBasedRoute requiredPermission={["documents:create", "documents:manage"]}><ReceiveEntrance /></RoleBasedRoute>)} />
          <Route path="documents/entrance/drafts" element={<Navigate to="/admin/documents/entrance" replace />} />
          <Route path="documents/entrance/add" element={<Navigate to="/admin/documents/entrance/receive" replace />} />
          <Route path="documents/entrance/edit/:id" element={<Navigate to="/admin/documents/entrance" replace />} />
          <Route path="documents/product-requests" element={withAdminSuspense(<RoleBasedRoute requiredPermission="documents:view"><ProductRequestsList /></RoleBasedRoute>)} />
          <Route path="documents/product-requests/add" element={withAdminSuspense(<RoleBasedRoute requiredPermission={["documents:create", "documents:manage"]}><AddProductRequest /></RoleBasedRoute>)} />
          <Route path="documents/product-requests/edit/:id" element={withAdminSuspense(<RoleBasedRoute requiredPermission={["documents:edit", "documents:manage"]}><AddProductRequest /></RoleBasedRoute>)} />
          <Route path="documents/product-requests/:id" element={withAdminSuspense(<RoleBasedRoute requiredPermission="documents:view"><ProductRequestReview /></RoleBasedRoute>)} />
          <Route path="documents/writeoff" element={withAdminSuspense(<RoleBasedRoute requiredPermission="documents:view"><WriteOffs /></RoleBasedRoute>)} />
          <Route path="documents/writeoff/new" element={withAdminSuspense(<RoleBasedRoute requiredPermission={["documents:create", "documents:manage"]}><WriteOffCreate /></RoleBasedRoute>)} />
          <Route path="documents/realization" element={withAdminSuspense(<RoleBasedRoute requiredPermission="documents:view"><DocumentsRealization /></RoleBasedRoute>)} />          <Route path="company/user" element={withAdminSuspense(<RoleBasedRoute adminOnly requiredPermission="staff:view"><Users /></RoleBasedRoute>)} />
          <Route path="company/user/edit/:id" element={withAdminSuspense(<RoleBasedRoute adminOnly requiredPermission="staff:manage"><UserForm /></RoleBasedRoute>)} />
          <Route path="company/user/add" element={withAdminSuspense(<RoleBasedRoute adminOnly requiredPermission="staff:manage"><UserForm /></RoleBasedRoute>)} />          <Route path="company/organization" element={withAdminSuspense(<RoleBasedRoute adminOnly><Organization /></RoleBasedRoute>)} />
          <Route path="storage/nomenclature" element={withAdminSuspense(<RoleBasedRoute requiredPermission="storage:view"><Storage /></RoleBasedRoute>)} />
          <Route path="storage/nomenclature/add/product" element={withAdminSuspense(<RoleBasedRoute requiredPermission="storage:manage"><AddStorageProduct /></RoleBasedRoute>)} />
          <Route path="storage/product/:id" element={withAdminSuspense(<RoleBasedRoute requiredPermission="storage:view"><Product /></RoleBasedRoute>)} />          <Route path="add-product" element={<Navigate to="/admin/storage/nomenclature/add/product" replace />} />
          <Route path="settings" element={withAdminSuspense(<RoleBasedRoute adminOnly><SettingsPage /></RoleBasedRoute>)} />
          <Route path="finance" element={withAdminSuspense(<RoleBasedRoute requiredPermission="finance:view"><Finance /></RoleBasedRoute>)} />          <Route path="*" element={withAdminSuspense(<AdminNotFound />)} />
        </Route>


        <Route path="/admin/login" element={<AdminLogin />} />
        <Route path="/admin/reset-password" element={withAdminSuspense(<PasswordResetRequest />)} />
        <Route path="/admin/reset-password/verify" element={withAdminSuspense(<PasswordResetVerify />)} />
        <Route path="/admin/reset-password/complete" element={withAdminSuspense(<PasswordResetComplete />)} />
        <Route path="*" element={<LandingNotFound />} />
      </Routes>
      {!hideHeader && <Footer />}
    </>
  );
}

function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <AppWithLayout />
      </BrowserRouter>
    </HelmetProvider>
  );
}

export default App;