import Link from 'next/link';
import { notFound } from 'next/navigation';
import { LEGAL_DOCS, LEGAL_UPDATED } from '@/lib/legal-content';

export function generateStaticParams() {
  return Object.keys(LEGAL_DOCS).map((doc) => ({ doc }));
}

export default async function LegalPage({
  params,
}: {
  params: Promise<{ doc: string }>;
}) {
  const { doc } = await params;
  const content = LEGAL_DOCS[doc];
  if (!content) notFound();

  return (
    <div className="min-h-screen bg-[var(--background)] px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/login"
          className="text-sm font-medium text-[var(--accent)] hover:underline"
        >
          ← Back
        </Link>
        <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold text-slate-900">{content.title}</h1>
          <p className="mt-1 text-xs text-slate-400">{LEGAL_UPDATED}</p>
          <div className="mt-6 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {content.body}
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">
          LineFree — queue, notify, enjoy.
        </p>
      </div>
    </div>
  );
}
