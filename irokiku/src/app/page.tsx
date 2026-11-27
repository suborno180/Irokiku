import { Suspense } from "react";
import IroKikuApp, { type InitialUrlParams } from "@/components/IroKikuApp";

interface HomeProps {
  searchParams: Promise<{
    book?: string;
    ch?: string;
    cat?: string;
    type?: string;
    track?: string;
    tab?: string;
    view?: string;
  }>;
}

async function HomeContent({ searchParams }: HomeProps) {
  const params = await searchParams;
  const initialParams: InitialUrlParams = {
    book: typeof params.book === "string" ? params.book : undefined,
    ch: typeof params.ch === "string" ? params.ch : undefined,
    cat: typeof params.cat === "string" ? params.cat : undefined,
    type: typeof params.type === "string" ? params.type : undefined,
    track: typeof params.track === "string" ? params.track : undefined,
    tab: typeof params.tab === "string" ? params.tab : undefined,
    view: typeof params.view === "string" ? params.view : undefined,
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
