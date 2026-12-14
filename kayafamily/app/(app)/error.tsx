"use client";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page" style={{ display: "grid", placeItems: "center", minHeight: "60vh", textAlign: "center" }}>
      <div>
        <h1 className="title" style={{ fontSize: 30 }}>Quelque chose <span className="serif">a coincé</span></h1>
        <p className="subtitle" style={{ margin: "10px auto 20px" }}>{error.digest ? `Référence ${error.digest}` : error.message}</p>
        <button className="btn btn-primary" onClick={reset}>Réessayer</button>
      </div>
    </div>
  );
}
