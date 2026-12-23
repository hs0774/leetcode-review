import { invokedProblem } from "../integration/platforms";
import { start } from "./app";
void invokedProblem().then((problem) => start(true, problem));
