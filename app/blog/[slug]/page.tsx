import { notFound, permanentRedirect } from 'next/navigation';

export default async function BlogArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug === 'how-to-flip-your-mood-in-60-seconds') {
    permanentRedirect('/moods/60-second-mood-reset');
  }

  notFound();
}
