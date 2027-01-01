import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import {
  authenticatePasskey,
  isPasskeySupported,
  isPlatformAuthenticatorAvailable,
  registerPasskey,
} from "@/lib/auth/client";

import { AuthForm } from "./AuthForm";

const { replace, query } = vi.hoisted(() => ({
  replace: vi.fn(),
  query: { current: "" },
}));

vi.mock("@/lib/auth/client", () => ({
  authenticatePasskey: vi.fn(),
  isPasskeySupported: vi.fn(() => true),
  isPlatformAuthenticatorAvailable: vi.fn(async () => true),
  registerPasskey: vi.fn(),
}));

const auth = vi.hoisted(() => ({ clearAuth: vi.fn(), refreshSession: vi.fn() }));
vi.mock("@/components/providers/AuthProvider", () => ({ useAuth: () => auth }));

vi.mock("@/hooks/useProgressRouter", () => ({
  useProgressRouter: () => ({ replace }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query.current),
}));

const mockedRegister = registerPasskey as unknown as ReturnType<typeof vi.fn>;

async function submitRegistration(username: string) {
  const user = userEvent.setup();
  render(<AuthForm />);
  await user.click(
    await screen.findByRole("button", { name: /create account/i }),
  );
  await user.type(screen.getByLabelText(/username/i), username);
  await user.click(screen.getByRole("button", { name: /create account/i }));
}

// The general error box, as opposed to the message under the username field.
const errorBox = (text: string) =>
  screen.getByText(text).closest(".border-red-500\\/30");

// Whoever was held before is not the person who just signed in, and a failed
// check keeps the held user.
describe("AuthForm session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const expectClearedThenChecked = async () => {
    await waitFor(() => expect(auth.refreshSession).toHaveBeenCalledTimes(1));
    expect(auth.clearAuth).toHaveBeenCalledTimes(1);
    expect(auth.clearAuth).toHaveBeenCalledBefore(auth.refreshSession);
  };

  it("drops the held user before checking after a sign-in", async () => {
    render(<AuthForm />);
    await userEvent.click(
      await screen.findByRole("button", { name: "Sign In with Passkey" }),
    );
    await expectClearedThenChecked();
  });

  it("drops the held user before checking after a registration", async () => {
    mockedRegister.mockResolvedValue({});
    await submitRegistration("sam");
    await expectClearedThenChecked();
  });
});

describe("AuthForm registration errors", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("shows a taken username under the username field", async () => {
    mockedRegister.mockRejectedValue(
      new ApiError("usernameTaken", 409, "Username already exists"),
    );
    await submitRegistration("sam");

    expect(await screen.findByText("Username already exists")).toBeInTheDocument();
    expect(errorBox("Username already exists")).toBeNull();
  });

  it("shows a username validation issue under the field", async () => {
    mockedRegister.mockRejectedValue(
      new ApiError("validation", 400, "Username must be 3-50 characters", [
        { path: "username", message: "Username must be 3-50 characters" },
      ]),
    );
    await submitRegistration("ab");

    await waitFor(() =>
      expect(errorBox("Username must be 3-50 characters")).toBeNull(),
    );
  });

  it("shows other failures in the general error box", async () => {
    mockedRegister.mockRejectedValue(
      new ApiError("verificationFailed", 400, "Registration verification failed"),
    );
    await submitRegistration("sam");

    await screen.findByText("Registration verification failed");
    expect(
      screen.getByRole("button", { name: "Create Account with Passkey" }),
    ).toBeEnabled();
    expect(errorBox("Registration verification failed")).not.toBeNull();
  });
});

describe("AuthForm after signing in", () => {
  beforeEach(() => {
    replace.mockClear();
  });

  const redirects = [
    ["redirect=%2Finvite%2Fabc", "/invite/abc"],
    ["redirect=https%3A%2F%2Fevil.example", "/dashboard"],
    ["", "/dashboard"],
  ];

  it.each(redirects)("with ?%s goes to %s", async (search, expected) => {
    query.current = search;
    vi.mocked(authenticatePasskey).mockResolvedValue(undefined as never);
    const user = userEvent.setup();
    render(<AuthForm />);

    await user.click(
      await screen.findByRole("button", { name: "Sign In with Passkey" }),
    );

    await waitFor(() => expect(replace).toHaveBeenCalledWith(expected));
    // The next page is still loading, so the form must not be usable again.
    expect(screen.getByRole("button", { name: /Loading/ })).toBeDisabled();
  });

  it.each(redirects)(
    "with ?%s goes to %s after registering",
    async (search, expected) => {
      query.current = search;
      mockedRegister.mockResolvedValue({});

      await submitRegistration("sam");

      await waitFor(() => expect(replace).toHaveBeenCalledWith(expected));
      expect(screen.getByRole("button", { name: /Loading/ })).toBeDisabled();
    },
  );
});

describe("AuthForm mode", () => {
  it.each([
    ["mode=register", "Create Account with Passkey"],
    ["mode=other", "Sign In with Passkey"],
    ["", "Sign In with Passkey"],
  ])("with ?%s offers %s", async (search, name) => {
    query.current = search;
    render(<AuthForm />);
    expect(await screen.findByRole("button", { name })).toBeInTheDocument();
  });
});

describe("AuthForm support for passkeys", () => {
  it("does not take a press before it knows", async () => {
    vi.mocked(isPlatformAuthenticatorAvailable).mockReturnValue(
      new Promise(() => {}),
    );
    render(<AuthForm />);
    expect(
      screen.getByRole("button", { name: "Sign In with Passkey" }),
    ).toBeDisabled();
  });

  it("warns when the device has no authenticator of its own", async () => {
    vi.mocked(isPlatformAuthenticatorAvailable).mockResolvedValue(false);
    render(<AuthForm />);
    expect(
      await screen.findByText("Limited Passkey Support"),
    ).toBeInTheDocument();
  });

  it("offers only a refresh to a browser without passkeys", async () => {
    vi.mocked(isPasskeySupported).mockReturnValue(false);
    render(<AuthForm />);
    expect(
      await screen.findByRole("heading", { name: "Passkeys Not Supported" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
