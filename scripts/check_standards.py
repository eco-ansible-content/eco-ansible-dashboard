#!/usr/bin/env python3
"""Show guide changes since the last reviewed revision; never changes local policy."""
import base64
import difflib
from pathlib import Path

if __package__:
    from .collect_status import GitHub
    from .standard_definitions import DEFINITIONS
else:
    from collect_status import GitHub
    from standard_definitions import DEFINITIONS


def main():
    import os
    api = GitHub(os.environ.get('GH_TOKEN') or os.environ.get('GITHUB_TOKEN'))
    slug = 'eco-ansible-content/collections-standards'
    repo = api.data(f'/repos/{slug}')
    if repo.get('private') is not False:
        raise ValueError('Standards repository must be public')
    latest = api.data(f'/repos/{slug}/commits/main')['sha']
    reviewed = DEFINITIONS['reviewed_guide_commit']
    def guide(ref):
        value = api.data(f'/repos/{slug}/contents/ci-standards-collection-developer.md', {'ref': ref})
        return base64.b64decode(value['content']).decode().splitlines(keepends=True)
    changes = list(difflib.unified_diff(guide(reviewed), guide(latest), fromfile=f'reviewed/{reviewed}', tofile=f'latest/{latest}'))
    print(f'Reviewed commit: {reviewed}\nLatest main commit: {latest}')
    print(''.join(changes) if changes else 'Guide content is unchanged since the reviewed commit.')
    print('Review config/standards.json and docs/maintaining-standards.md before changing rules. No files were changed.')


if __name__ == '__main__':
    main()
