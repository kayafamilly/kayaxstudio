import { notFound } from "next/navigation";
import { NoteEditor } from "@/components/NoteEditor";
import { getRow, listProjects, type Note } from "@/lib/data";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return { title: getRow<Note>("notes", id)?.title ?? "Note" };
}

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const note = getRow<Note>("notes", id);
  if (!note) notFound();
  const project = listProjects().find((p) => p.id === note.project_id);
  return <NoteEditor key={note.id} note={{ id: note.id, title: note.title, body: note.body, kind: note.kind, createdBy: note.created_by }} projectName={project?.name ?? null} />;
}
