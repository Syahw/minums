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

export function App() {
  const release = useLatestRelease();

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-bg text-fg">
        <Navbar />
        <main>
          <Hero release={release} />
          <ProductShowcase />
          <Features />
          <BottleStudio />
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
