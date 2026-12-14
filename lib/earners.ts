import type { City, Range, Tag } from "./data";

export type EarnerKind = "Business" | "Service" | "Professional";

/** A business or service with its typical monthly economics for ONE well-run outlet / practice
 *  in a mid-size (tier-2) Indian city, 2026 planning estimates. City demand and spending power
 *  scale these up or down. */
export interface Earner {
  id: string;
  name: string;
  kind: EarnerKind;
  revenue: Range;          // monthly revenue, lean -> strong outlet (INR, tier-2 baseline)
  margin: number;          // net profit margin after all running costs
  invest: Range;           // capital needed to start (INR)
  drivers: Partial<Record<Tag, number>>; // which city traits drive demand, with weights
  tierBoost?: [number, number, number];  // extra multiplier for tier 1 / 2 / 3 cities
  needs?: string;          // qualification or licence that gates entry
  planId?: string;         // matching business in the full cost planner
  why: string;
}

const L = 100000;

export const EARNERS: Earner[] = [
  { id: "diagnostic", name: "Diagnostic lab / sample-collection centre", kind: "Service", revenue: [6 * L, 15 * L], margin: 0.25, invest: [15 * L, 60 * L], drivers: { healthcare: 3, residential: 1, growth: 1, affluent: 1 }, needs: "Pathologist on panel, NABL accreditation helps", why: "Preventive health checks and doctor referrals give steady, repeat volume." },
  { id: "dental", name: "Dental clinic", kind: "Professional", revenue: [4 * L, 10 * L], margin: 0.35, invest: [15 * L, 40 * L], drivers: { healthcare: 2, affluent: 2, residential: 1, corporate: 1 }, needs: "BDS/MDS degree", why: "High-ticket treatments (implants, aligners) with strong word of mouth." },
  { id: "physio", name: "Physiotherapy & rehab clinic", kind: "Professional", revenue: [2 * L, 5 * L], margin: 0.4, invest: [5 * L, 15 * L], drivers: { healthcare: 2, corporate: 1, affluent: 1, residential: 1 }, needs: "BPT/MPT degree", why: "Desk-job back pain, sports injuries and post-surgery rehab; low capex." },
  { id: "pharmacy", name: "Pharmacy / medical store", kind: "Business", revenue: [5 * L, 12 * L], margin: 0.12, invest: [8 * L, 20 * L], drivers: { healthcare: 2, residential: 2, growth: 1 }, needs: "Registered pharmacist + drug licence", planId: "pharmacy", why: "Recession-proof daily demand; chronic-care customers return monthly." },
  { id: "coaching", name: "Competitive-exam coaching centre", kind: "Service", revenue: [4 * L, 15 * L], margin: 0.35, invest: [5 * L, 20 * L], drivers: { students: 3, education: 2, government: 1 }, planId: "coaching", why: "Fees collected upfront; a few toppers drive enrolments for years." },
  { id: "preschool", name: "Pre-school / daycare", kind: "Service", revenue: [3 * L, 8 * L], margin: 0.3, invest: [10 * L, 30 * L], drivers: { residential: 2, corporate: 1, affluent: 1, tech: 1 }, why: "Working parents pay premium fees; franchise brands give fast trust." },
  { id: "skills", name: "IT & skills training institute", kind: "Service", revenue: [2 * L, 8 * L], margin: 0.35, invest: [5 * L, 15 * L], drivers: { students: 2, tech: 1, education: 1, growth: 1 }, why: "Job-linked courses (data, cloud, design) sell well to graduates." },
  { id: "cloudkitchen", name: "Cloud kitchen", kind: "Business", revenue: [4 * L, 10 * L], margin: 0.15, invest: [6 * L, 15 * L], drivers: { students: 2, tech: 1, corporate: 1, food: 1, startup: 1 }, planId: "cloudkitchen", why: "Delivery-app demand with no dine-in rent; can run multiple brands." },
  { id: "cafe", name: "Café / coffee shop", kind: "Business", revenue: [5 * L, 12 * L], margin: 0.15, invest: [15 * L, 35 * L], drivers: { students: 1, nightlife: 1, tech: 1, affluent: 1, startup: 1, tourism: 1 }, planId: "cafe", why: "Coffee and snacks carry 65–70% gross margins in busy locations." },
  { id: "restaurant", name: "Restaurant (dine-in)", kind: "Business", revenue: [10 * L, 25 * L], margin: 0.12, invest: [30 * L, 80 * L], drivers: { food: 2, tourism: 1, nightlife: 1, affluent: 1 }, planId: "restaurant", why: "Large ticket sizes; weekends and events drive volume." },
  { id: "bakery", name: "Bakery & sweets", kind: "Business", revenue: [4 * L, 10 * L], margin: 0.18, invest: [10 * L, 25 * L], drivers: { food: 2, residential: 1, pilgrimage: 1, trade: 1 }, planId: "bakery", why: "Daily essentials plus festival and celebration-cake spikes." },
  { id: "kirana", name: "Supermarket / kirana store", kind: "Business", revenue: [8 * L, 20 * L], margin: 0.06, invest: [8 * L, 25 * L], drivers: { residential: 2, growth: 1 }, tierBoost: [0.95, 1, 1.1], planId: "kirana", why: "Thin margins but very high, steady turnover near housing." },
  { id: "salon", name: "Unisex salon & spa", kind: "Business", revenue: [3 * L, 8 * L], margin: 0.25, invest: [10 * L, 25 * L], drivers: { affluent: 2, corporate: 1, residential: 1, nightlife: 1 }, planId: "salon", why: "Repeat visits every 3–6 weeks; bridal packages add big tickets." },
  { id: "gym", name: "Gym / fitness studio", kind: "Business", revenue: [3 * L, 8 * L], margin: 0.3, invest: [20 * L, 50 * L], drivers: { corporate: 1, affluent: 1, tech: 1, students: 1 }, planId: "gym", why: "Annual memberships paid upfront; personal training is high-margin." },
  { id: "itservices", name: "IT services / software development", kind: "Service", revenue: [5 * L, 20 * L], margin: 0.25, invest: [5 * L, 15 * L], drivers: { tech: 2, startup: 2, corporate: 1 }, tierBoost: [1.2, 0.95, 0.75], planId: "itagency", why: "High billing rates; local talent pool and clients keep utilisation up." },
  { id: "digital", name: "Digital marketing agency", kind: "Service", revenue: [3 * L, 10 * L], margin: 0.3, invest: [3 * L, 8 * L], drivers: { startup: 2, trade: 1, growth: 1, tourism: 1 }, tierBoost: [1.15, 1, 0.85], planId: "digitalagency", why: "Monthly retainers from local businesses moving online." },
  { id: "ca", name: "CA / tax & GST compliance practice", kind: "Professional", revenue: [2 * L, 8 * L], margin: 0.45, invest: [2 * L, 6 * L], drivers: { trade: 2, industrial: 1, startup: 1, growth: 1 }, needs: "CA / tax-practitioner qualification", why: "Every GST-registered business needs monthly filings: sticky retainers." },
  { id: "realestate", name: "Real-estate brokerage", kind: "Service", revenue: [3 * L, 12 * L], margin: 0.4, invest: [3 * L, 10 * L], drivers: { growth: 2, corporate: 1, residential: 1, affluent: 1 }, needs: "RERA agent registration", planId: "realestate", why: "1–2% commission on deals; fast-growing areas see heavy rental churn." },
  { id: "interior", name: "Interior design & modular furniture", kind: "Service", revenue: [5 * L, 15 * L], margin: 0.2, invest: [8 * L, 20 * L], drivers: { growth: 2, affluent: 1, residential: 1, corporate: 1 }, tierBoost: [1.1, 1, 0.9], why: "New flats need full fit-outs; project sizes ₹3–15 L each." },
  { id: "coworking", name: "Co-working space", kind: "Business", revenue: [5 * L, 15 * L], margin: 0.2, invest: [30 * L, 80 * L], drivers: { startup: 2, tech: 2, corporate: 1 }, tierBoost: [1.2, 0.9, 0.6], planId: "coworking", why: "Hybrid work and startups prefer flexible desks over long leases." },
  { id: "coliving", name: "PG / co-living / hostel", kind: "Business", revenue: [3 * L, 10 * L], margin: 0.3, invest: [10 * L, 40 * L], drivers: { students: 2, tech: 1, corporate: 1, education: 1 }, why: "Migrant students and young professionals keep occupancy high." },
  { id: "homestay", name: "Homestay / boutique hotel", kind: "Business", revenue: [4 * L, 15 * L], margin: 0.25, invest: [20 * L, 80 * L], drivers: { tourism: 3, pilgrimage: 2, nightlife: 1 }, why: "Tourist footfall and OTA listings fill rooms at good daily rates." },
  { id: "travel", name: "Travel agency / tour operator", kind: "Service", revenue: [3 * L, 10 * L], margin: 0.2, invest: [3 * L, 10 * L], drivers: { tourism: 2, pilgrimage: 1, corporate: 1, affluent: 1 }, planId: "travel", why: "Packages, pilgrim tours and corporate travel carry 10–20% commission." },
  { id: "wellness", name: "Ayurveda / wellness centre", kind: "Service", revenue: [2 * L, 6 * L], margin: 0.3, invest: [8 * L, 20 * L], drivers: { tourism: 2, healthcare: 1, affluent: 1, pilgrimage: 1 }, needs: "BAMS doctor for treatments", why: "Wellness tourists and stressed professionals pay for multi-day programmes." },
  { id: "events", name: "Event management & wedding services", kind: "Service", revenue: [3 * L, 12 * L], margin: 0.25, invest: [3 * L, 10 * L], drivers: { affluent: 2, food: 1, tourism: 1, growth: 1 }, why: "Big wedding budgets; a few large events make the year." },
  { id: "mobilerepair", name: "Mobile & electronics repair", kind: "Service", revenue: [2 * L, 5 * L], margin: 0.3, invest: [3 * L, 8 * L], drivers: { students: 1, residential: 1, trade: 1, growth: 1 }, planId: "mobilerepair", why: "Low capex, high-margin repairs plus accessories." },
  { id: "laundry", name: "Laundry / dry cleaning", kind: "Service", revenue: [2 * L, 5 * L], margin: 0.25, invest: [6 * L, 15 * L], drivers: { corporate: 1, tech: 1, students: 1, affluent: 1 }, planId: "laundry", why: "Busy professionals and PGs outsource laundry weekly." },
  { id: "carcare", name: "Car / bike service & detailing", kind: "Service", revenue: [3 * L, 8 * L], margin: 0.25, invest: [8 * L, 25 * L], drivers: { corporate: 1, affluent: 1, industrial: 1, growth: 1 }, why: "Rising vehicle ownership; detailing and ceramic coating are high-margin." },
  { id: "optical", name: "Optical store", kind: "Business", revenue: [2 * L, 5 * L], margin: 0.3, invest: [6 * L, 15 * L], drivers: { healthcare: 1, residential: 1, students: 1, corporate: 1 }, needs: "Optometrist for eye tests", why: "Frames and lenses carry 50%+ gross margins." },
  { id: "pets", name: "Pet shop & grooming", kind: "Business", revenue: [2 * L, 5 * L], margin: 0.25, invest: [5 * L, 12 * L], drivers: { affluent: 2, tech: 1, residential: 1 }, why: "Pet ownership is booming in metros; food and grooming are recurring." },
  { id: "boutique", name: "Clothing boutique / ethnic wear", kind: "Business", revenue: [4 * L, 10 * L], margin: 0.18, invest: [10 * L, 25 * L], drivers: { textile: 2, affluent: 1, trade: 1, tourism: 1 }, planId: "boutique", why: "Festival and wedding seasons drive strong sell-through." },
  { id: "studio", name: "Photography & content studio", kind: "Service", revenue: [2 * L, 6 * L], margin: 0.35, invest: [5 * L, 15 * L], drivers: { startup: 1, affluent: 1, tourism: 1, growth: 1 }, planId: "studio", why: "Weddings, brands and creators need shoots year-round." },
  { id: "ecommerce", name: "E-commerce / D2C brand", kind: "Business", revenue: [3 * L, 12 * L], margin: 0.15, invest: [5 * L, 20 * L], drivers: { textile: 1, startup: 1, trade: 1, tech: 1, industrial: 1 }, planId: "ecommerce", why: "Local manufacturing access lowers product cost for online sales." },
  { id: "wholesale", name: "Textile / garment wholesale trading", kind: "Business", revenue: [15 * L, 40 * L], margin: 0.05, invest: [25 * L, 80 * L], drivers: { textile: 3, trade: 2 }, why: "Huge volumes through trade networks; margin made on turnover." },
  { id: "hardware", name: "Building materials & hardware supply", kind: "Business", revenue: [10 * L, 30 * L], margin: 0.07, invest: [15 * L, 50 * L], drivers: { growth: 2, industrial: 1, trade: 1, residential: 1 }, why: "Construction booms keep contractors buying every week." },
  { id: "logistics", name: "Courier franchise & warehousing", kind: "Service", revenue: [4 * L, 12 * L], margin: 0.15, invest: [8 * L, 30 * L], drivers: { port: 2, trade: 2, industrial: 1, growth: 1 }, why: "E-commerce and trade flows need last-mile and storage capacity." },
  { id: "facility", name: "Security & facility-management services", kind: "Service", revenue: [5 * L, 20 * L], margin: 0.1, invest: [3 * L, 10 * L], drivers: { corporate: 2, industrial: 2, government: 1 }, needs: "PSARA licence for security", why: "Offices, factories and societies sign annual manpower contracts." },
  { id: "foodprocessing", name: "Packaged snacks / food processing", kind: "Business", revenue: [5 * L, 15 * L], margin: 0.12, invest: [15 * L, 40 * L], drivers: { food: 2, industrial: 1, trade: 1, pilgrimage: 1 }, why: "Regional snacks sell through local retail, tourists and online." },
  { id: "jewellery", name: "Jewellery store", kind: "Business", revenue: [20 * L, 60 * L], margin: 0.06, invest: [50 * L, 200 * L], drivers: { affluent: 2, trade: 1, textile: 1, pilgrimage: 1 }, needs: "BIS hallmarking registration", why: "Gold buying for weddings and festivals; very high ticket size." },
  { id: "ev", name: "EV / e-scooter dealership & service", kind: "Business", revenue: [4 * L, 12 * L], margin: 0.12, invest: [15 * L, 40 * L], drivers: { growth: 2, students: 1, residential: 1, government: 1 }, why: "Fast EV adoption and subsidies; service and spares add recurring income." },
];

export interface EarnerRank {
  e: Earner;
  profit: Range;      // estimated monthly net profit, lean -> strong
  revenue: number;    // typical monthly revenue
  payback: number;    // months to recover average investment at lean-case profit
  demand: number;     // 0..100 demand fit for this city
  matched: Tag[];
  affordable: boolean;
}

/** Rank all earners for a city by estimated monthly profit, weighted by local demand fit. */
export function topEarners(city: City, cash: number, n = 20): EarnerRank[] {
  const spend = Math.pow(city.wage / 0.85, 1.1); // spending power vs tier-2 baseline
  return EARNERS.map((e) => {
    const weights = Object.entries(e.drivers) as [Tag, number][];
    const total = weights.reduce((s, [, w]) => s + w, 0);
    const matchedW = weights.filter(([t]) => city.tags.includes(t));
    const fit = matchedW.reduce((s, [, w]) => s + w, 0) / total; // 0..1
    const mul = spend * (0.55 + 0.85 * fit) * (e.tierBoost?.[city.tier - 1] ?? 1);
    const round = (v: number) => Math.round(v / 1000) * 1000;
    const profit: Range = [round(e.revenue[0] * mul * e.margin), round(e.revenue[1] * mul * e.margin)];
    const typical = (profit[0] + profit[1]) / 2;
    const avgInvest = (e.invest[0] + e.invest[1]) / 2;
    return {
      e, profit, revenue: round(((e.revenue[0] + e.revenue[1]) / 2) * mul),
      payback: Math.max(1, Math.round(avgInvest / Math.max(1, profit[0]))),
      demand: Math.round(fit * 100),
      matched: matchedW.sort((a, b) => b[1] - a[1]).map(([t]) => t),
      affordable: e.invest[0] <= cash * 0.7, // keep ~30% for the move itself and reserves
      score: typical * (0.6 + fit),
    };
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map(({ score, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
}
