import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import { lazy, Suspense } from "react";
import Index from "./pages/Index.tsx";
import Auth from "./pages/Auth.tsx";
// Páginas que quase não se abrem: só baixam quando alguém entra nelas
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const Settings = lazy(() => import("./pages/Settings.tsx"));
const OAuthCallback = lazy(() => import("./pages/OAuthCallback.tsx"));
const AdminUsers = lazy(() => import("./pages/AdminUsers.tsx"));
import { RequireAuth } from "@/components/auth/RequireAuth";

// Sem refazer tudo cada vez que a janela volta ao foco (os dados já se atualizam sozinhos
// pelo refetchInterval de cada consulta); dado de até 1 min é reaproveitado ao trocar de tela.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, staleTime: 60_000, retry: 1 },
  },
});

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={null}>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/oauth/google-ads/callback" element={<OAuthCallback />} />
            <Route path="/" element={<RequireAuth><Index /></RequireAuth>} />
            <Route path="/settings" element={<RequireAuth><Settings /></RequireAuth>} />
            <Route path="/admin/users" element={<RequireAuth><AdminUsers /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
