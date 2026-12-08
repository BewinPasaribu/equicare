"""
Static cross-check: every write path found in dataService.js is matched
against the field allow-lists in firestore.rules.

This does NOT execute Firestore rules — it verifies that no code path
writes a field that has no home in any allow-list, which is the specific
failure mode that would break the app after deploying hardened rules.
"""
import re, sys

rules = open("firestore.rules").read()

def group(name):
    m = re.search(rf"function {name}\(\) \{{\s*return \[(.*?)\];", rules, re.S)
    if not m:
        sys.exit(f"FATAL: group {name} not found in rules")
    return set(re.findall(r"'([^']+)'", m.group(1)))

DATA_ENTRY = group("dataEntryFields")
CANCEL = group("cancelFields")
LEADER_SIGN = group("leaderSignFields")
ARCHIVE = group("archiveFields")
DH_APPROVE = group("deptHeadApproveFields")
DH_REJECT = group("deptHeadRejectFields")

# Fields each code path actually writes (from reading dataService.js /
# the Edit modals). serverTimestamp fields included.
PATHS = {
    "EditPemakaianModal -> updateRow (operator)": (
        {"noBatch","batchCategory","monthCode","kelengkapanPartSebelum","visualSebelum",
         "bau","tidakAdaSisaProdukSebelum","mulaiTgl","mulaiJam","selesaiTgl","selesaiJam",
         "kelengkapanPartSetelah","visualSetelah","dilakukanParaf","leaderName",
         "keterangan","updatedAt"},
        [DATA_ENTRY], "operator/leader/depthead edit"),

    "EditPembersihanModal -> updateRow (operator)": (
        {"noBatch","batchCategory","monthCode","tanggal","jamMulai","jamSelesai",
         "dilakukanParaf","visual","bau","tidakAdaSisaProduk","leaderName",
         "keterangan","updatedAt"},
        [DATA_ENTRY], "operator/leader/depthead edit"),

    "cancelRow (semua peran)": (
        {"dibatalkan","dibatalkanAlasan","dibatalkanOlehNama","dibatalkanOlehUid",
         "dibatalkanPada","updatedAt"},
        [CANCEL], "cancel branch"),

    "approveRowsByLeader step 1 (leader tanda tangan)": (
        {"leaderApprovalDate","leaderApprovedName","leaderSignature","updatedAt"},
        [LEADER_SIGN], "leader sign branch"),

    "approveRowsByLeader step 2 (arsipkan batch)": (
        {"archived","archivedAt","approvalDate","approvalSignature","approvedBy","updatedAt"},
        [ARCHIVE], "leader archive branch"),

    "approveRowsBatch (dept head setujui)": (
        {"approvedBy","approvalSignature","approvalDate","updatedAt"},
        [DH_APPROVE], "depthead approve branch"),

    "rejectBatch (dept head batalkan)": (
        {"archived","archivedAt","approvalDate","approvalSignature","approvedBy",
         "leaderApprovalDate","leaderApprovedName","leaderSignature","updatedAt"},
        [DH_REJECT], "depthead reject branch"),
}

print("=" * 72)
print("VERIFIKASI: apakah setiap jalur penulisan tercakup aturan baru?")
print("=" * 72)

fail = False
for name, (written, allowed_groups, branch) in PATHS.items():
    allowed = set().union(*allowed_groups)
    missing = written - allowed
    if missing:
        fail = True
        print(f"\n[X] GAGAL  {name}")
        print(f"        cabang : {branch}")
        print(f"        field tidak diizinkan: {sorted(missing)}")
    else:
        print(f"\n[OK] {name}")
        print(f"        cabang : {branch}  ({len(written)} field, semua diizinkan)")

print("\n" + "=" * 72)
print("VERIFIKASI KEAMANAN: field terlarang benar-benar tertutup untuk operator?")
print("=" * 72)
FORBIDDEN_FOR_OPERATOR = [
    "leaderApprovalDate","leaderApprovedName","leaderSignature",
    "approvalDate","approvalSignature","approvedBy","archived","archivedAt",
    "dilakukanUid","dilakukanNama",
]
for f in FORBIDDEN_FOR_OPERATOR:
    status = "MASIH BISA DITULIS (BAHAYA)" if f in DATA_ENTRY else "terblokir"
    mark = "[X]" if f in DATA_ENTRY else "[OK]"
    print(f"{mark} {f:<22} -> {status}")
    if f in DATA_ENTRY:
        fail = True

print("\n" + "=" * 72)
print("HASIL AKHIR:", "ADA MASALAH — JANGAN DEPLOY" if fail else "SEMUA LOLOS")
print("=" * 72)
sys.exit(1 if fail else 0)
