#!/usr/bin/env python3
"""Create AccountsApi users and print the JSON expected by the k6 load test."""

import argparse
import json
import secrets
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


MAX_USERS = 100
DEFAULT_USERS = 32


def parse_count(value: str) -> int:
    try:
        count = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("count must be an integer") from exc
    if not 1 <= count <= MAX_USERS:
        raise argparse.ArgumentTypeError(f"count must be between 1 and {MAX_USERS}")
    return count


def create_account(sign_up_url: str, timeout: float) -> dict[str, str]:
    for _ in range(5):
        account = {
            "username": f"loadtest{secrets.token_hex(4)}",
            "password": secrets.token_urlsafe(24),
        }
        request = Request(
            sign_up_url,
            data=json.dumps(account).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urlopen(request, timeout=timeout) as response:
                if 200 <= response.status < 300:
                    return account
                raise RuntimeError(
                    f"Signup for {account['username']} returned HTTP {response.status}"
                )
        except HTTPError as exc:
            if exc.code == 409:
                continue
            detail = exc.read().decode("utf-8", errors="replace")
            raise RuntimeError(
                f"Signup for {account['username']} returned HTTP {exc.code}: {detail}"
            ) from exc
        except URLError as exc:
            raise RuntimeError(
                f"Could not reach AccountsApi for {account['username']}: {exc.reason}"
            ) from exc
    raise RuntimeError("Could not find an unused generated username after 5 attempts")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Create test accounts and print credentials for Secret Manager."
    )
    parser.add_argument(
        "--accounts-url",
        required=True,
        help="AccountsApi base URL, for example https://accounts.example.com",
    )
    parser.add_argument(
        "--count",
        type=parse_count,
        default=DEFAULT_USERS,
        help=f"number of accounts to create (default: {DEFAULT_USERS}, maximum: {MAX_USERS})",
    )
    parser.add_argument("--timeout", type=float, default=15, help="request timeout in seconds")
    args = parser.parse_args()

    parsed_url = urlsplit(args.accounts_url)
    if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc:
        parser.error("--accounts-url must be an absolute http(s) URL")
    if args.timeout <= 0:
        parser.error("--timeout must be positive")

    sign_up_url = f"{args.accounts_url.rstrip('/')}/sign_up"
    created_accounts = []
    try:
        for _ in range(args.count):
            created_accounts.append(create_account(sign_up_url, args.timeout))
    except RuntimeError as exc:
        json.dump(created_accounts, sys.stdout, indent=2)
        sys.stdout.write("\n")
        print(
            f"Stopped after creating {len(created_accounts)} of {args.count} accounts: {exc}",
            file=sys.stderr,
        )
        return 1

    json.dump(created_accounts, sys.stdout, indent=2)
    sys.stdout.write("\n")
    print(
        f"Created {len(created_accounts)} accounts; copy the JSON output into Secret Manager.",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
