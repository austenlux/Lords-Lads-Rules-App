/**
 * Title section with optional TOC and search-highlighted title.
 */
import React, { useRef, useEffect } from 'react';
import { View, Text, TouchableOpacity, Animated } from 'react-native';
import { decodeHtmlEntities, normalizeSearchQuery } from '../utils/searchUtils';
import { scaleFontSize } from '../utils/scaleFontSize';
import HighlightedMarkdown from './HighlightedMarkdown';
import { useTheme } from '../context/ThemeContext';

export default function TitleSection({ title, content, searchQuery, onNavigate, styles, markdownStyles }) {
  const { accent, accentGlow, titleFontStyle, bodyFontStyle } = useTheme();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;
  const decodedTitle = decodeHtmlEntities(title);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 300, useNativeDriver: true }),
    ]).start();
  }, [fadeAnim, slideAnim]);

  function extractTableOfContents() {
    if (!content) return { mainContent: '', tocContent: '' };
    const lines = content.split('\n');
    const tocLines = [];
    const contentLines = [];
    let isToc = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.trim().startsWith('*') && line.includes('[') && line.includes(']') && line.includes('#')) {
        isToc = true;
        tocLines.push(line);
      } else if (isToc && !line.trim().startsWith('*')) {
        isToc = false;
        contentLines.push(...lines.slice(i));
        break;
      } else if (!isToc) {
        contentLines.push(line);
      }
    }
    return { tocContent: tocLines.join('\n'), mainContent: contentLines.join('\n') };
  }

  const { tocContent, mainContent } = extractTableOfContents();
  const trimmedSearchQuery = normalizeSearchQuery(searchQuery);

  const handleTocLinkPress = (url) => {
    if (url.startsWith('#')) {
      const sectionTitle = decodeURIComponent(url.slice(1));
      if (onNavigate) onNavigate(sectionTitle);
      return false;
    }
    return true;
  };

  const titleStyle = {
    fontSize: scaleFontSize(48),
    textAlign: 'center',
    marginBottom: 24,
    color: accent,
    fontWeight: 'bold',
    textShadowColor: accentGlow,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 20,
    ...titleFontStyle,
  };

  return (
    <View style={styles.titleContainer}>
      <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }], width: '100%', alignItems: 'center' }}>
        <View style={styles.titleWrapper}>
          <TouchableOpacity activeOpacity={1}>
            <Text style={titleStyle} numberOfLines={1} adjustsFontSizeToFit>
              {trimmedSearchQuery.length >= 2
                ? decodedTitle
                    .split(new RegExp(`(${trimmedSearchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
                    .map((part, i) =>
                      part.toLowerCase() === trimmedSearchQuery.toLowerCase() ? (
                        <Text
                          key={i}
                          style={[{ fontSize: scaleFontSize(48), fontWeight: 'bold', color: accent, textShadowColor: accentGlow, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 20 }, titleFontStyle, styles.highlightedText]}
                        >
                          {part}
                        </Text>
                      ) : (
                        part
                      )
                    )
                : decodedTitle}
            </Text>
          </TouchableOpacity>
        </View>
      </Animated.View>
      <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }], width: '100%', alignItems: 'center' }}>
        {mainContent && (
          <View style={styles.subtitleWrapper}>
            <HighlightedMarkdown
              content={mainContent}
              searchQuery={searchQuery}
              style={{
                ...markdownStyles,
                body: { ...markdownStyles.body, fontSize: scaleFontSize(20), textAlign: 'center', color: 'rgba(225, 225, 225, 0.9)', lineHeight: 32, paddingHorizontal: 32, letterSpacing: 0.5, ...bodyFontStyle },
                paragraph: { marginBottom: 20, color: '#E1E1E1', textAlign: 'center', ...bodyFontStyle },
              }}
            />
          </View>
        )}
        {tocContent && (
          <View style={styles.tocWrapper}>
            <HighlightedMarkdown
              content={tocContent}
              searchQuery={searchQuery}
              style={{
                ...markdownStyles,
                body: { ...markdownStyles.body, fontSize: scaleFontSize(16), color: '#E1E1E1', lineHeight: 24, ...bodyFontStyle },
                listItem: { ...markdownStyles.listItem, marginBottom: 12, marginTop: 12, ...bodyFontStyle },
                bullet_list: { ...markdownStyles.bullet_list, marginTop: 16 },
                link: { ...markdownStyles.link, textDecorationLine: 'none', ...bodyFontStyle },
              }}
              onLinkPress={handleTocLinkPress}
            />
          </View>
        )}
      </Animated.View>
    </View>
  );
}
