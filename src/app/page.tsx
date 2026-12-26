import { HomeFaq } from "@/components/faq/HomeFaq";
import { ComingSoonList, Decades, Hero, HowItWorks, NewOn4k, Plans, Returns, ShowSets } from "@/components/home/sections";
import { OurStory } from "@/components/home/OurStory";
import { readHome } from "@/components/home/data";
import { pageMeta } from "@/lib/seo";
import "@/components/home/home.css";
import "@/components/plans/plans.css";

export const metadata = pageMeta({ path: "/" });

export default async function Home() {
  const home = await readHome();
  return (
    <>
      <Hero titles={home.hero} />
      <HowItWorks discs={home.box} />
      <NewOn4k titles={home.uhd} />
      <Decades decades={home.decades} />
      <ShowSets sets={home.sets} />
      <ComingSoonList titles={home.soon} />
      <Plans discs={home.hero} />
      <Returns />
      <HomeFaq />
      <OurStory />
    </>
  );
}
