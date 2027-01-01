import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import { logger } from './utils/logger';
import './App.css';

// Import pages here (we'll create these next)
const HomePage = React.lazy(() => import('./pages/HomePage'));
const MediaPage = React.lazy(() => import('./pages/MediaPage'));
const AddMediaPage = React.lazy(() => import('./pages/AddMediaPage'));
const EditMediaPage = React.lazy(() => import('./pages/EditMediaPage'));
const MediaDetailPage = React.lazy(() => import('./pages/MediaDetailPage'));
const YearsPage = React.lazy(() => import('./pages/YearsPage'));
const YearDetailPage = React.lazy(() => import('./pages/YearDetailPage'));
const LoginPage = React.lazy(() => import('./pages/LoginPage'));
const AdminPage = React.lazy(() => import('./pages/AdminPage'));
const AdminImportPage = React.lazy(() => import('./pages/AdminImportPage'));
const SettingsPage = React.lazy(() => import('./pages/SettingsPage'));
const PrivacyPage = React.lazy(() => import('./pages/PrivacyPage'));
const TermsPage = React.lazy(() => import('./pages/TermsPage'));
const NotFoundPage = React.lazy(() => import('./pages/NotFoundPage'));

const OwnQueryClient: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queryClient] = useState(() => new QueryClient());
  useEffect(() => () => queryClient.clear(), [queryClient]);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
};

// Gives each signed-in person their own data and pages, so that nothing one
// person could see is left for the next, or after signing out. Requests still
// running at that point answer to the old client, which is no longer shown.
// The key is the id, so a token refresh changes nothing.
const PerUser: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  return <OwnQueryClient key={user?.id ?? 'signed-out'}>{children}</OwnQueryClient>;
};

const App: React.FC = () => {
  // Log app version in development
  useEffect(() => {
    logger.info('ACA Archive v0.1.0');
    logger.info('Environment:', process.env.NODE_ENV);
  }, []);

  return (
    <AuthProvider>
      <Router>
        <Toaster 
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#2C1810',
              color: '#F5F1E8',
              fontFamily: 'Georgia, serif',
            },
            success: {
              iconTheme: {
                primary: '#D4AF37',
                secondary: '#F5F1E8',
              },
            },
            error: {
              iconTheme: {
                primary: '#8B1538',
                secondary: '#F5F1E8',
              },
            },
          }}
        />
        <div className="min-h-screen bg-library-cream">
          <Navbar />
          <main className="py-8">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <PerUser>
                <React.Suspense fallback={
                  <div className="text-center p-10">
                    <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-library-wood border-t-library-gold"></div>
                    <p className="mt-4 text-library-wood font-serif">Loading...</p>
                  </div>
                }>
                  <Routes>
                    <Route path="/" element={<HomePage />} />
                  
                    {/* Collection routes */}
                    <Route path="/collection" element={<MediaPage />} />
                    <Route path="/media/new" element={<AddMediaPage />} />
                    <Route path="/media/:id/edit" element={<EditMediaPage />} />
                    <Route path="/media/:id" element={<MediaDetailPage />} />

                    {/* Backward-compatibility redirects for old book URLs */}
                    <Route path="/books" element={<Navigate to="/collection" replace />} />
                    <Route path="/books/new" element={<Navigate to="/media/new" replace />} />
                  
                    {/* Other routes */}
                    <Route path="/years" element={<YearsPage />} />
                    <Route path="/years/:id" element={<YearDetailPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/admin/import" element={<AdminImportPage />} />
                    <Route path="/admin" element={<AdminPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                    <Route path="/privacy" element={<PrivacyPage />} />
                    <Route path="/terms" element={<TermsPage />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                </React.Suspense>
              </PerUser>
            </div>
          </main>
          <footer className="bg-library-brown py-6 border-t border-library-saddle/30">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="flex flex-col sm:flex-row justify-center items-center gap-4 mb-3">
                <Link 
                  to="/privacy" 
                  className="text-library-cream/70 hover:text-library-gold text-sm font-serif transition-colors"
                >
                  Privacy Policy
                </Link>
                <span className="hidden sm:inline text-library-cream/50">•</span>
                <Link 
                  to="/terms" 
                  className="text-library-cream/70 hover:text-library-gold text-sm font-serif transition-colors"
                >
                  Terms of Service
                </Link>
              </div>
              <p className="text-center text-library-cream/70 text-sm font-serif">
                &copy; {new Date().getFullYear()} ACA Archive. All rights reserved.
              </p>
            </div>
          </footer>
        </div>
      </Router>
    </AuthProvider>
  );
};

export default App;
