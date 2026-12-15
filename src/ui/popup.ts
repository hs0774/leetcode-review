import { invokedProblem } from "../integration/leetcode";
import { start } from "./app";
void invokedProblem().then((problem) => start(true, problem));
