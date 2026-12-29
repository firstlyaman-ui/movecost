import Planner from "@/components/Planner";

export default function Home() {
  return (
    <main className="wrap">
      <header className="hero">
        <div className="brand">MoveCost</div>
        <h1>Plan your next move with a clearer budget.</h1>
        <p>Enter a city, the business you want to run and the cash you have. Get minimum and average costs for rent, groceries, utilities, EMIs and business setup, the emergency fund to keep aside, and which businesses fit that city best.</p>
      </header>
      <Planner />
      <footer className="foot">Indian city and business planning models · INR · 2026 assumptions, not live quotes</footer>
    </main>
  );
}
