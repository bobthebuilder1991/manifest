import { useEffect, useRef, type ReactNode } from "react";
import { ClerkProvider, SignIn, SignUp, Show, useClerk } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Redirect, Route, Switch, useLocation, Router as WouterRouter } from "wouter";
import { ErrorBoundary } from "@/components/error-boundary";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import Home from "@/pages/home";
import Dashboard from "@/pages/dashboard";
import GlassesHub from "@/pages/glasses-hub";
import PairDevice from "@/pages/pair-device";
import LibraryPage from "@/pages/library";
import Studio from "@/pages/studio";
import Publish from "@/pages/publish";
import Integrations from "@/pages/integrations";
import Settings from "@/pages/settings";
import Shared from "@/pages/shared";

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false } } });

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "#83F6A3",
    colorForeground: "#0B1010",
    colorMutedForeground: "#697C76",
    colorDanger: "hsl(356 66% 44%)",
    colorBackground: "#F4F7F5",
    colorInput: "#F4F7F5",
    colorInputForeground: "#0B1010",
    colorNeutral: "#0B1010",
    fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif",
    borderRadius: "0.75rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-[#F4F7F5] rounded-2xl w-[440px] max-w-full overflow-hidden border border-[#D8E0DC] shadow-[0_30px_60px_-30px_rgba(11,16,16,0.25)]",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-[#0B1010] font-semibold text-2xl",
    headerSubtitle: "text-[#697C76]",
    socialButtonsBlockButtonText: "text-[#0B1010] font-medium",
    formFieldLabel: "text-[#0B1010] font-medium",
    footerActionLink: "text-[#176D38] font-medium hover:text-[#0B1010]",
    footerActionText: "text-[#697C76]",
    dividerText: "text-[#697C76]",
    identityPreviewEditButton: "text-[#176D38]",
    formFieldSuccessText: "text-[#176D38]",
    alertText: "text-[#0B1010]",
    logoBox: "justify-center",
    logoImage: "h-10 w-10",
    socialButtonsBlockButton: "border border-[#D8E0DC] bg-[#F4F7F5] hover:bg-[#E8EFEB]",
    formButtonPrimary: "bg-[#0B1010] text-[#F4F7F5] hover:bg-[#26302C] rounded-full",
    formFieldInput: "bg-[#F4F7F5] border-[#C6D2CC] text-[#0B1010]",
    footerAction: "justify-center",
    dividerLine: "bg-[#D8E0DC]",
    alert: "bg-[#83F6A3]/15 border border-[#83F6A3]/50",
    otpCodeFieldInput: "border-[#C6D2CC] text-[#0B1010]",
    formFieldRow: "gap-2",
    main: "gap-5",
  },
};

function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="paper-grid flex min-h-[100dvh] flex-col items-center justify-center gap-6 bg-background px-4 py-10">
      {children}
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Imagine it. Speak it. Wear it. Share it.</p>
    </div>
  );
}

function SignInPage() {
  return <AuthFrame><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></AuthFrame>;
}

function SignUpPage() {
  return <AuthFrame><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></AuthFrame>;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);
  return null;
}

function HomeRedirect() {
  return (
    <>
      <Show when="signed-in"><Redirect to="/dashboard" /></Show>
      <Show when="signed-out"><Home /></Show>
    </>
  );
}

function protect(Page: () => ReactNode) {
  return function Protected() {
    return (
      <>
        <Show when="signed-in"><Page /></Show>
        <Show when="signed-out"><Redirect to="/" /></Show>
      </>
    );
  };
}

const PDashboard = protect(Dashboard);
const PGlassesHub = protect(GlassesHub);
const PPairDevice = protect(PairDevice);
const PLibrary = protect(LibraryPage);
const PStudio = protect(Studio);
const PPublish = protect(Publish);
const PIntegrations = protect(Integrations);
const PSettings = protect(Settings);

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: "Back to your studio", subtitle: "Sign in to keep building what you wear" } },
        signUp: { start: { title: "Start with a sentence", subtitle: "Create your manifest account" } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <TooltipProvider>
          <RoutedErrorBoundary>
            <Switch>
              <Route path="/" component={HomeRedirect} />
              <Route path="/sign-in/*?" component={SignInPage} />
              <Route path="/sign-up/*?" component={SignUpPage} />
              <Route path="/dashboard" component={PDashboard} />
              <Route path="/hub" component={PGlassesHub} />
              <Route path="/pair-device" component={PPairDevice} />
              <Route path="/library" component={PLibrary} />
              <Route path="/studio/:id" component={PStudio} />
              <Route path="/publish/:id" component={PPublish} />
              <Route path="/integrations" component={PIntegrations} />
              <Route path="/settings" component={PSettings} />
              <Route path="/shared/:token" component={Shared} />
              <Route component={NotFound} />
            </Switch>
          </RoutedErrorBoundary>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
