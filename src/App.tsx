import { Connection } from "@/components/Connection";
import { Scissors } from "lucide-react";
export default function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-5xl flex-col justify-between p-6 sm:p-14">
      <header className="flex items-center gap-3 text-sm">
        <Scissors aria-hidden /> Storefront · Development
      </header>
      <div className="py-16">
        <h1 className="font-display text-5xl tracking-tight sm:text-7xl">
          Collection preview
        </h1>
        <p className="mt-5 max-w-md">
          The storefront is in development. Shopping is unavailable.
        </p>
      </div>
      <Connection />
    </main>
  );
}
