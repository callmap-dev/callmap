package main

import (
	"fmt"
	"slices"
	"strings"

	"github.com/callmap-dev/callmap/callmap-go/internal/scope"
)

func folderOf(path string) string {
	if slash := strings.LastIndex(path, "/"); slash >= 0 {
		return path[:slash]
	}
	return ""
}

func foldersOf(path string) []string {
	folders := strings.Split(path, "/")
	return folders[:len(folders)-1]
}

func nameOf(path string) string {
	return path[strings.LastIndex(path, "/")+1:]
}

func isInReviewScope(path string, effective []string) bool {
	return !slices.ContainsFunc(foldersOf(path), scope.IsSkippedDirectory) && scope.InScope(path, effective)
}

func isBelowAMarkerFolder(path string, markerFolders map[string]bool) bool {
	folders := foldersOf(path)
	for index := range folders {
		if markerFolders[strings.Join(folders[:index+1], "/")] {
			return true
		}
	}
	return markerFolders[""]
}

func walkReads(language scope.Language, path string, markerFolders map[string]bool) bool {
	return language.HoldsFile(path) &&
		!slices.ContainsFunc(foldersOf(path), language.WalkSkipsFolder) &&
		(language.MarkerFile == "" || isBelowAMarkerFolder(path, markerFolders))
}

func claimsAnyOf(language scope.Language, inScope []string, files []string) bool {
	markerFolders := map[string]bool{}
	for _, path := range files {
		if nameOf(path) == language.MarkerFile {
			markerFolders[folderOf(path)] = true
		}
	}
	return slices.ContainsFunc(inScope, func(path string) bool { return walkReads(language, path, markerFolders) })
}

var goFiles = scope.LanguageOf("go")

func otherLanguageLinesOf(inScope []string, files []string) []string {
	lines := []string{}
	for _, other := range scope.Languages {
		if other.Language != goFiles.Language && claimsAnyOf(other, inScope, files) {
			lines = append(lines, fmt.Sprintf("%s read only the %s files. Run %s review for the %s files.", command, goFiles.Name, other.Command, other.Name))
		}
	}
	return lines
}
