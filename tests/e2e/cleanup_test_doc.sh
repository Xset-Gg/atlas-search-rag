#!/bin/bash
# remove any leftover upload_test.txt from earlier runs so the E2E starts clean
ID=$(curl -s localhost:8000/api/documents | python3 -c "import sys,json; print(next((x['id'] for x in json.load(sys.stdin)['documents'] if x['filename']=='upload_test.txt'),''))")
[ -n "$ID" ] && curl -s -o /dev/null -w "cleaned leftover %{http_code}\n" -X DELETE localhost:8000/api/documents/$ID
exit 0
