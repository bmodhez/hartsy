/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        matte: "#08090b",
        neonBlue: "#0ab0ff",
        neonRed: "#ff2f5d",
        glass: "rgba(255,255,255,0.06)",
      },
      fontFamily: {
        display: ["Syne", "sans-serif"],
        body: ["Poppins", "sans-serif"],
        accent: ["Space Grotesk", "sans-serif"],
      },
      boxShadow: {
        neonBlue: "0 0 20px rgba(10,176,255,0.55)",
        neonRed: "0 0 20px rgba(255,47,93,0.45)",
      },
      backgroundImage: {
        grain:
          "radial-gradient(circle at 15% 20%, rgba(10,176,255,0.12), transparent 35%), radial-gradient(circle at 85% 80%, rgba(255,47,93,0.14), transparent 40%)",
      },
    },
  },
  plugins: [],
};
