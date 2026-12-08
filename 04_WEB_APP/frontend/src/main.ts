import "./styles.css";
import { App } from "./app";

const mount = document.getElementById("app");
if (!mount) throw new Error("Missing #app mount point.");

const app = new App(mount);
void app.start();
