"""Create a separate Bingo passphrase verifier inside Outpost's mounted LUKS volume."""

import getpass
import hashlib
import json
import os
from pathlib import Path


def main():
    destination = Path('/run/sunday-dashboard-bridge/bingo-auth.json')
    if not os.path.ismount(destination.parent):
        raise SystemExit('Protected credential volume is not mounted')
    if destination.exists():
        print('Bingo auth verifier already exists; leaving it unchanged')
        return
    first = getpass.getpass('Bingo admin passphrase: ')
    second = getpass.getpass('Repeat Bingo admin passphrase: ')
    if first != second or not 16 <= len(first) <= 1024:
        raise SystemExit('Passphrases must match and be 16–1024 characters')
    salt = os.urandom(16)
    verifier = {
        'version': 1,
        'algorithm': 'scrypt',
        'salt': salt.hex(),
        'hash': hashlib.scrypt(first.encode(), salt=salt, n=16384, r=8, p=1, dklen=64).hex(),
    }
    fd = os.open(destination, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    try:
        with os.fdopen(fd, 'w') as output:
            json.dump(verifier, output)
            output.write('\n')
    except BaseException:
        destination.unlink(missing_ok=True)
        raise
    print('Protected Bingo auth verifier created')


if __name__ == '__main__':
    main()
