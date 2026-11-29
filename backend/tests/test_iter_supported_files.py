from pathlib import Path

from localnest.documents.discovery import MAX_DEPTH, iter_supported_files


def names(path: Path) -> list[str]:
    return sorted(file.name for file in iter_supported_files(path))


def test_yields_supported_files_in_all_subfolders(tmp_path: Path) -> None:
    (tmp_path / "a.txt").write_text("a")
    (tmp_path / "sub").mkdir()
    (tmp_path / "sub" / "b.pdf").write_text("b")
    (tmp_path / "sub" / "c.DOCX").write_text("c")

    assert names(tmp_path) == ["a.txt", "b.pdf", "c.DOCX"]


def test_skips_unsupported_files(tmp_path: Path) -> None:
    (tmp_path / "a.txt").write_text("a")
    (tmp_path / "image.jpeg").write_text("x")
    (tmp_path / "program.exe").write_text("x")

    assert names(tmp_path) == ["a.txt"]


def test_has_no_depth_limit(tmp_path: Path) -> None:
    deep = tmp_path.joinpath(*[f"level{i}" for i in range(MAX_DEPTH + 5)])
    deep.mkdir(parents=True)
    (deep / "deep.md").write_text("deep")

    assert names(tmp_path) == ["deep.md"]


def test_single_supported_file_yields_itself(tmp_path: Path) -> None:
    file = tmp_path / "a.txt"
    file.write_text("hello")

    (result,) = iter_supported_files(file)

    assert result.path == file
    assert result.extension == ".txt"
    assert result.size_bytes == 5


def test_single_unsupported_file_yields_nothing(tmp_path: Path) -> None:
    file = tmp_path / "program.exe"
    file.write_text("x")

    assert names(file) == []


def test_empty_folder_yields_nothing(tmp_path: Path) -> None:
    assert names(tmp_path) == []
