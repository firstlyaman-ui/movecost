import Planner from "@/components/Planner";

export default function Home() {
  return (
    <main className="wrap">
      <header className="hero">
        <div className="brand">MoveCost</div>
        <h1>What will it really cost to move — and start up — in a new city?</h1>
        <p>Enter a city, the business you want to run and the cash you have. Get minimum and average costs for rent, groceries, utilities, EMIs and business setup, the emergency fund to keep aside, and which businesses fit that city best.</p>
      </header>
      <Planner />
      <footer className="foot">33 Indian cities · 19 business types · all figures in ₹ (2026 estimates)</footer>
    </main>
  );
}
