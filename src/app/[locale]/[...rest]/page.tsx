import { notFound } from "next/navigation";
import { Suspense } from "react";

/** Any address that matches no screen: shows the translated not-found page instead of the framework's English default. */
export default function UnknownPage({ params }: PageProps<"/[locale]/[...rest]">) {
  return (
    <Suspense fallback={null}>
      <Missing params={params} />
    </Suspense>
  );
}

async function Missing({ params }: Pick<PageProps<"/[locale]/[...rest]">, "params">) {
  await params;
  return notFound();
}
