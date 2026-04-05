import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "framer-motion";
import App from "./App";
import "./styles.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <MotionConfig
      transition={{
        duration: 0.32,
        ease: [0.22, 1, 0.36, 1],
      }}
      reducedMotion="user"
    >
      <App />
    </MotionConfig>
  </React.StrictMode>
);
