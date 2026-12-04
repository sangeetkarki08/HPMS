import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="card max-w-md p-6 text-center">
        <h1 className="page-title">Not found</h1>
        <p className="muted mt-2">This page doesn&apos;t exist, or you&apos;re not a member of this project.</p>
        <Link href="/projects" className="btn btn-primary mt-4">Go to your projects</Link>
      </div>
    </div>
  );
}
