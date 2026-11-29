package scope

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
)

// languages.json is a copy of packages/scope/languages.json, because go install builds from the
// files of this module only. A test of the repo fails when the 2 copies differ.
//
//go:embed languages.json
var languagesFile []byte

// SkippedFolders names the folders that a walk skips, by name and by name prefix.
type SkippedFolders struct {
	SkippedFolders  []string `json:"skippedFolders"`
	SkippedPrefixes []string `json:"skippedPrefixes"`
}

func (skipped SkippedFolders) skips(name string) bool {
	return slices.Contains(skipped.SkippedFolders, name) ||
		slices.ContainsFunc(skipped.SkippedPrefixes, func(prefix string) bool { return strings.HasPrefix(name, prefix) })
}

// Language holds the file rules of one language of the languages data file.
type Language struct {
	SkippedFolders
	Language   string   `json:"language"`
	Name       string   `json:"name"`
	Command    string   `json:"command"`
	Extensions []string `json:"extensions"`
	MarkerFile string   `json:"markerFile"`
}

type languages struct {
	EveryWalk SkippedFolders `json:"everyWalk"`
	Languages []Language     `json:"languages"`
}

func languagesOf(file []byte) (languages, error) {
	decoder := json.NewDecoder(bytes.NewReader(file))
	decoder.DisallowUnknownFields()
	var read languages
	if err := decoder.Decode(&read); err != nil {
		return languages{}, fmt.Errorf("the languages data file is not valid: %w", err)
	}
	return read, nil
}

var languagesData = func() languages {
	read, err := languagesOf(languagesFile)
	if err != nil {
		panic(err)
	}
	return read
}()

// Languages holds every language of the languages data file, in the order of the file.
var Languages = languagesData.Languages

// LanguageOf is the language of the languages data file with the language tag of a graph
// document.
func LanguageOf(tag string) Language {
	index := slices.IndexFunc(Languages, func(language Language) bool { return language.Language == tag })
	if index < 0 {
		panic(fmt.Sprintf("the languages data file holds no language %s", tag))
	}
	return Languages[index]
}

// IsSkippedDirectory names the folders that the walk of every language skips.
func IsSkippedDirectory(name string) bool {
	return languagesData.EveryWalk.skips(name)
}

// WalkSkipsFolder names the folders that the walk of the language skips.
func (language Language) WalkSkipsFolder(name string) bool {
	return IsSkippedDirectory(name) || language.skips(name)
}

// HoldsFile tells whether a file is a file of the language, by its extension.
func (language Language) HoldsFile(path string) bool {
	return slices.ContainsFunc(language.Extensions, func(extension string) bool { return strings.HasSuffix(path, extension) })
}
