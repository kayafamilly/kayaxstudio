import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page" style={{ display: "grid", placeItems: "center", minHeight: "70vh", textAlign: "center" }}>
      <div>
        <div className="orb" data-brain="none" style={{ width: 64, height: 64, margin: "0 auto 18px" }}><span /></div>
        <h1 className="title" style={{ fontSize: 34 }}>Rien <span className="serif">ici</span></h1>
        <p className="subtitle" style={{ margin: "10px auto 20px" }}>Cette page n&apos;existe pas, ou elle a été supprimée.</p>
        <Link href="/" className="btn btn-primary">Retour à Aujourd&apos;hui</Link>
      </div>
    </div>
  );
}
