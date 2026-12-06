"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0 }}>
        <div style={{ textAlign: "center" }}>
          <h1>CommerceLab is having trouble</h1>
          <p>Please refresh the page in a moment.</p>
          <button onClick={reset}>Try again</button>
        </div>
      </body>
    </html>
  );
}
