import { redirect } from "next/navigation";
import { Merk } from "../components/Merk";
import { isNieuw } from "@/lib/neurona/setup";

export const dynamic = "force-dynamic";
export const metadata = { title: "Inloggen" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  if (await isNieuw()) redirect("/setup");
  const { error, next } = await searchParams;
  return (
    <div className="center">
      <form className="authcard" action="/api/auth/login" method="post">
        <Merk />
        <h2 style={{ margin: "22px 0 4px" }}>Inloggen</h2>
        {error ? <div className="melding fout" style={{ marginTop: 10 }}>E-mail of wachtwoord klopt niet.</div> : null}
        <input type="hidden" name="next" value={next ?? "/"} />
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="email" required />
        <label htmlFor="password">Wachtwoord</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
        <button className="btn" type="submit" style={{ width: "100%", marginTop: 22 }}>Inloggen</button>
      </form>
    </div>
  );
}
