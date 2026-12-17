import { useState } from "react";
import { MotionConfig } from "motion/react";
import { Navbar } from "./components/Navbar";
import { Hero } from "./components/Hero";
import { ProductShowcase } from "./components/ProductShowcase";
import { Features } from "./components/Features";
import { BottleStudio } from "./components/BottleStudio";
import { SmartScanner } from "./components/SmartScanner";
import { HowItWorks } from "./components/HowItWorks";
import { DownloadSection } from "./components/DownloadSection";
import { Faq } from "./components/Faq";
import { Footer } from "./components/Footer";
import { useLatestRelease } from "./hooks/useLatestRelease";
import type { HeroCharmId } from "./components/HeroBottle3D";

export function App() {
  const release = useLatestRelease();
  const [charmRequest, setCharmRequest] = useState<{ id: HeroCharmId; seq: number } | null>(null);

  const handleTryCharmInHero = (id: HeroCharmId) => {
    setCharmRequest((prev) => ({ id, seq: (prev?.seq ?? 0) + 1 }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-bg text-fg">
        <Navbar />
        <main>
          <Hero release={release} externalCharmRequest={charmRequest} />
          <ProductShowcase />
          <Features />
          <BottleStudio onTryCharm={handleTryCharmInHero} />
          <SmartScanner />
          <HowItWorks />
          <DownloadSection release={release} />
          <Faq />
        </main>
        <Footer />
      </div>
    </MotionConfig>
  );
}
