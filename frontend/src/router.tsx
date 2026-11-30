import { createBrowserRouter, Link, Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { Layout } from "./components/Layout";
import { useMe, useSignIn } from "./lib/auth";
import { Button, Empty } from "./components/ui";
import { Landing } from "./pages/Landing";
import { Shops } from "./pages/Shops";
import { ShopPage } from "./pages/ShopPage";
import { MyPurchases } from "./pages/MyPurchases";
import { Merchant } from "./pages/Merchant";
import { Moderation } from "./pages/Moderation";
import { Admin } from "./pages/Admin";
import { Verify } from "./pages/Verify";
import { Demo } from "./pages/Demo";
import { Notifications } from "./pages/Notifications";

/** Pages that need a session. Roles are re-checked by the API (read from the contract). */
function RequireSession({ children, role }: { children: ReactNode; role?: "admin" | "moderator" }) {
  const { data: me } = useMe();
  const { signIn, pending } = useSignIn();
  if (!me) {
    return (
      <Empty title="Connexion requise" action={<Button loading={pending} onClick={() => signIn()}>Se connecter avec MetaMask</Button>}>
        La connexion se fait en signant un message gratuit avec votre wallet : ni mot de passe, ni email.
      </Empty>
    );
  }
  if (role === "admin" && !me.isAdmin) return <Navigate to="/" replace />;
  if (role === "moderator" && !me.isModerator) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function NotFound() {
  return (
    <Empty title="Page introuvable" action={<Link to="/" className="link">Retour à l'accueil</Link>}>
      Cette adresse n'existe pas.
    </Empty>
  );
}

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Landing /> },
      { path: "/commerces", element: <Shops /> },
      { path: "/commerces/:id", element: <ShopPage /> },
      { path: "/verifier", element: <Verify /> },
      { path: "/verifier/:id", element: <Verify /> },
      { path: "/demo", element: <Demo /> },
      { path: "/mes-achats", element: <RequireSession><MyPurchases /></RequireSession> },
      { path: "/commercant", element: <RequireSession><Merchant /></RequireSession> },
      { path: "/notifications", element: <RequireSession><Notifications /></RequireSession> },
      { path: "/moderation", element: <RequireSession role="moderator"><Moderation /></RequireSession> },
      { path: "/admin", element: <RequireSession role="admin"><Admin /></RequireSession> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);
