import { CameraPage } from "@/containers/Camera/CameraPage";
import { useEffect } from "react";

// Opened from a project's QR on a phone, so it needs no account
const CameraRoute = () => {
  useEffect(() => {
    document.title = "Camera";
  }, []);
  return <CameraPage />;
};

export default CameraRoute;
