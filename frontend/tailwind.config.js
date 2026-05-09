/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        matte: "#030305",
        neonBlue: "#a78bfa",
        neonRed: "#ff6fae",
        glass: "rgba(255,255,255,0.055)",
      },
      fontFamily: {
        display: ["Playfair Display", "serif"],
        body: ["DM Sans", "sans-serif"],
        accent: ["Space Grotesk", "sans-serif"],
      },
      boxShadow: {
        neonBlue: "0 0 24px rgba(167,139,250,0.42)",
        neonRed: "0 0 24px rgba(255,111,174,0.38)",
      },
      backgroundImage: {
        grain:
          "radial-gradient(ellipse 80% 55% at 50% -10%, rgba(167,139,250,0.18), transparent 68%), radial-gradient(circle at 16% 22%, rgba(255,111,174,0.12), transparent 32%), radial-gradient(circle at 82% 78%, rgba(247,213,139,0.08), transparent 38%)",
      },
    },
  },
  plugins: [],
};
