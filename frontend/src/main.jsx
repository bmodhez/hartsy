import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "framer-motion";
import App from "./App";
import "./styles.css";

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "Unexpected app error",
    };
  }

  componentDidCatch(error) {
    // Keep stack traces available in devtools while showing a user-friendly fallback.
    console.error("[Hartsy] App crashed:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            background: "#08090b",
            color: "#f8fafc",
            padding: "24px",
            fontFamily: "DM Sans, sans-serif",
          }}
        >
          <div
            style={{
              width: "min(92vw, 540px)",
              border: "1px solid rgba(255,255,255,0.2)",
              borderRadius: "16px",
              background: "rgba(0,0,0,0.45)",
              padding: "16px 18px",
            }}
          >
            <p style={{ margin: 0, fontSize: "1rem", fontWeight: 600 }}>Something went wrong while loading the app.</p>
            <p style={{ margin: "10px 0 0", fontSize: "0.9rem", opacity: 0.85 }}>
              Please refresh once. If this keeps happening, open browser console and share the first error line.
            </p>
            {this.state.message ? (
              <p style={{ margin: "10px 0 0", fontSize: "0.82rem", opacity: 0.75 }}>Error: {this.state.message}</p>
            ) : null}
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <MotionConfig
      transition={{
        duration: 0.32,
        ease: [0.22, 1, 0.36, 1],
      }}
      reducedMotion="user"
    >
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </MotionConfig>
  </React.StrictMode>
);
