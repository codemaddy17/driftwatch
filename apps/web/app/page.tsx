import { Footer } from "@/components/Footer";
import { Hero } from "@/components/Hero";
import { How } from "@/components/How";
import { Nav } from "@/components/Nav";
import { Noise } from "@/components/Noise";
import { Safety } from "@/components/Safety";

export default function Home() {
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Noise />
        <How />
        <Safety />
      </main>
      <Footer />
    </>
  );
}
