import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders Notes header and New note button", () => {
  render(<App />);
  expect(screen.getByText("Notes")).toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: /new note/i })[0]).toBeInTheDocument();
});
