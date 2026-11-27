import { Suspense } from "react";
import IroKikuApp, { type InitialUrlParams } from "@/components/IroKikuApp";

interface HomeProps {
  searchParams: Promise<{
    book?: string;
    ch?: string;
    track?: string;
    tab?: string;
  }>;
}

async function HomeContent({ searchParams }: HomeProps) {
  const params = await searchParams;
  const initialParams: InitialUrlParams = {
    book: typeof params.book === "string" ? params.book : undefined,
    ch: typeof params.ch === "string" ? params.ch : undefined,
    track: typeof params.track === "string" ? params.track : undefined,
    tab: typeof params.tab === "string" ? params.tab : undefined,
  };

  return <IroKikuApp initialParams={initialParams} />;
}

export default function Home({ searchParams }: HomeProps) {
  return (
    <Suspense fallback={null}>
      <HomeContent searchParams={searchParams} />
    </Suspense>
  );
}
